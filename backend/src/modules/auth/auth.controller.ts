import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { AppError } from '../../shared/errors/AppError';
import { Throttle } from '@nestjs/throttler';
import { env } from '../../config/env';
import * as authService from './service';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  type ChangePasswordInput,
  type LoginInput,
} from './schemas';
import { REFRESH_COOKIE, REFRESH_COOKIE_PATH, type SessionMeta } from './session';

/** Atributos do cookie do refresh (doc: httpOnly, Secure, SameSite=Strict). */
function cookieBase(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: env.COOKIE_SAMESITE,
    path: REFRESH_COOKIE_PATH,
  };
}

function setRefreshCookie(res: Response, token: string, expiresAt: Date) {
  res.cookie(REFRESH_COOKIE, token, { ...cookieBase(), expires: expiresAt });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE, cookieBase());
}

function readRefreshCookie(req: Request): string | undefined {
  const value = (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function sessionMeta(req: Request): SessionMeta {
  return { userAgent: req.get('user-agent') ?? undefined };
}

@Controller('auth')
export class AuthController {
  @Post('register')
  @Throttle({ default: { limit: env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(201)
  register(@Body(new ZodValidationPipe(registerSchema)) body: unknown, @Req() req: Request) {
    return authService.register(body as Parameters<typeof authService.register>[0], req.ip);
  }

  /** Resposta: { user, accessToken }. O refresh vai só no cookie httpOnly. */
  @Post('login')
  @Throttle({ default: { limit: env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(200)
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response
  ) {
    const result = await authService.login(body as LoginInput, sessionMeta(req));
    setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
    return { user: result.user, accessToken: result.accessToken };
  }

  /** Lê o cookie, rotaciona a sessão e devolve { accessToken } com cookie novo. */
  @Post('refresh')
  @Throttle({ default: { limit: 3 * env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      const result = await authService.refresh(readRefreshCookie(req), sessionMeta(req));
      setRefreshCookie(res, result.refreshToken, result.refreshExpiresAt);
      return { accessToken: result.accessToken };
    } catch (error) {
      // 401: o cookie não serve mais, então é apagado. 409 (renovação concorrente)
      // não mexe no cookie: o navegador já recebeu o novo pela outra requisição.
      if (error instanceof AppError && error.statusCode === 401) clearRefreshCookie(res);
      throw error;
    }
  }

  /** Revoga a sessão no servidor e apaga o cookie. Pública: funciona com o access vencido. */
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    try {
      await authService.logout(readRefreshCookie(req));
    } finally {
      clearRefreshCookie(res);
    }
  }

  /** Troca de senha; derruba as outras sessões do usuário. */
  @Post('password')
  @Throttle({ default: { limit: env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } })
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  changePassword(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput
  ) {
    return authService.changePassword(requireTenant(req), requireUserId(req), req.user!.sid, body);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() req: AuthenticatedRequest) {
    return authService.me(requireTenant(req), requireUserId(req));
  }
}

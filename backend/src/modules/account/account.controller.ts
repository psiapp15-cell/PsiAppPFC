import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../../common/types/authenticated-request';
import { requireTenant, requireUserId } from '../../common/http/request-context';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { env } from '../../config/env';
import * as account from './service';
import {
  deleteAccountSchema,
  forgotPasswordSchema,
  recordRequestSchema,
  resetPasswordSchema,
  updateAccountSchema,
  type UpdateAccountInput,
} from './schemas';

const authLimit = { default: { limit: env.AUTH_RATE_LIMIT_PER_MINUTE, ttl: 60_000 } };

/** Rotas públicas de recuperação de senha (RF-016). */
@Controller('auth')
export class PasswordResetController {
  @Post('forgot-password')
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(202)
  forgot(@Body(new ZodValidationPipe(forgotPasswordSchema)) body: { email: string }) {
    account
      .requestPasswordReset(body.email)
      .catch((e) => console.error('[senha] falha ao gerar o link:', e instanceof Error ? e.message : e));
    return { message: 'Se houver uma conta com este e-mail, enviaremos um link para criar uma nova senha.' };
  }

  @Post('reset-password')
  @Throttle(authLimit)
  @HttpCode(204)
  reset(@Body(new ZodValidationPipe(resetPasswordSchema)) body: { token: string; newPassword: string }) {
    return account.resetPassword(body.token, body.newPassword);
  }
}

@Controller('users/me')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AccountController {
  @Get('account')
  get(@Req() req: AuthenticatedRequest) {
    return account.getAccount(requireTenant(req), requireUserId(req));
  }

  @Patch()
  update(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(updateAccountSchema)) body: UpdateAccountInput
  ) {
    return account.updateAccount(requireTenant(req), requireUserId(req), req.user!.role, body);
  }

  @Delete()
  @Throttle(authLimit)
  @HttpCode(204)
  remove(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(deleteAccountSchema)) body: { password: string }
  ) {
    return account.deleteAccount(requireTenant(req), requireUserId(req), req.user!.role, body.password);
  }

  @Post('consents')
  @HttpCode(201)
  consent(@Req() req: AuthenticatedRequest) {
    return account.acceptTerms(requireTenant(req), requireUserId(req), req.ip);
  }

  @Get('record-requests')
  @Roles('PATIENT', 'PSYCHOLOGIST')
  listRequests(@Req() req: AuthenticatedRequest) {
    return account.listRecordRequests(requireTenant(req), requireUserId(req), req.user!.role);
  }

  @Post('record-requests')
  @HttpCode(201)
  @Roles('PATIENT')
  requestRecord(
    @Req() req: AuthenticatedRequest,
    @Body(new ZodValidationPipe(recordRequestSchema)) body: { psychologistId: string }
  ) {
    return account.requestRecordAccess(requireTenant(req), requireUserId(req), body.psychologistId);
  }

  @Patch('record-requests/:id/answer')
  @Roles('PSYCHOLOGIST')
  answer(@Req() req: AuthenticatedRequest, @Param('id') id: string) {
    return account.answerRecordRequest(requireTenant(req), requireUserId(req), id);
  }
}

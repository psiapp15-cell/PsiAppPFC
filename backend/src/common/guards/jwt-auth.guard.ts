import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { verifyAccessToken, type JwtPayload } from '../../shared/utils/jwt';
import { prisma } from '../../shared/prisma/prismaClient';
import type { AuthenticatedRequest } from '../types/authenticated-request';

function invalidToken(): AppError {
  return new AppError(401, 'Token inválido ou expirado.', { code: ErrorCodes.TOKEN_INVALIDO });
}

/**
 * A sessão do token ainda vale? Família com uma sessão não revogada e não vencida,
 * do mesmo usuário e tenant, e papel do usuário igual ao do token. Assim logout,
 * reuso de refresh, troca de senha, remoção do usuário e mudança de papel passam
 * a valer na hora (antes o access token seguia válido até vencer, 15 min).
 */
async function sessionIsActive(payload: JwtPayload, now: Date): Promise<boolean> {
  const session = await prisma.session.findFirst({
    where: {
      familyId: payload.sid,
      userId: payload.sub,
      tenantId: payload.tenantId,
      revokedAt: null,
      expiresAt: { gt: now },
      user: { role: payload.role as never },
    },
    select: { id: true },
  });
  return !!session;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new AppError(401, 'Token de autenticação ausente ou inválido.');
    }

    let payload: JwtPayload;
    try {
      payload = verifyAccessToken(header.slice(7));
    } catch {
      throw invalidToken();
    }
    if (!(await sessionIsActive(payload, new Date()))) throw invalidToken();

    req.user = payload;
    req.tenantId = payload.tenantId;
    return true;
  }
}

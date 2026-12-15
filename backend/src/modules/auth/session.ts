import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { env } from '../../config/env';
import { recordAuditLog } from '../audit/service';

/**
 * Sessões de login (RF-002, etapa 3).
 *
 * - O refresh token é aleatório (256 bits), vai só no cookie httpOnly e o banco
 *   guarda apenas o hash SHA-256 (`tokenHash`). Vazar a tabela não vaza sessões.
 * - Rotação: cada renovação revoga a sessão atual (ROTATED) e cria outra na
 *   mesma família. O token antigo deixa de valer.
 * - Reuso: se um token já rotacionado volta depois da janela de tolerância, a
 *   família inteira é revogada (REUSE_DETECTED): alguém pode ter copiado o token.
 * - Janela de tolerância: duas abas podem renovar ao mesmo tempo com o mesmo
 *   cookie. A segunda recebe 409 REFRESH_CONCORRENTE (sem revogar nada) e o
 *   front tenta de novo, já com o cookie novo que a primeira recebeu.
 */

export const REFRESH_COOKIE = 'psiapp_refresh';
/** O cookie só é enviado para as rotas de autenticação. */
export const REFRESH_COOKIE_PATH = '/api/auth';
export const REUSE_GRACE_MS = 30_000;

const DAY_MS = 24 * 60 * 60 * 1000;

type Tx = Prisma.TransactionClient | typeof prisma;

export interface SessionMeta {
  userAgent?: string;
}

export interface IssuedSession {
  refreshToken: string;
  expiresAt: Date;
  /** Vai no access token (claim sid) para o guard conferir a sessão. */
  familyId: string;
}

export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sessionExpiry(now = new Date()): Date {
  return new Date(now.getTime() + env.SESSION_TTL_DAYS * DAY_MS);
}

function invalidSession(): AppError {
  return new AppError(401, 'Sessão inválida ou expirada. Entre novamente.', {
    code: ErrorCodes.TOKEN_INVALIDO,
  });
}

function concurrentRefresh(): AppError {
  return new AppError(409, 'A sessão acabou de ser renovada por outra aba. Tente de novo.', {
    code: ErrorCodes.REFRESH_CONCORRENTE,
  });
}

/** Auditoria não pode derrubar o login nem a renovação. */
async function audit(input: Parameters<typeof recordAuditLog>[0]): Promise<void> {
  try {
    await recordAuditLog(input);
  } catch {
    // ignora: o evento de segurança já foi tratado; o log é complementar.
  }
}

/** Cria uma sessão nova (login) ou a próxima da família (rotação). */
export async function createSession(
  user: { id: string; tenantId: string },
  meta: SessionMeta = {},
  options: { familyId?: string; now?: Date; tx?: Tx } = {}
): Promise<IssuedSession> {
  const now = options.now ?? new Date();
  const refreshToken = generateRefreshToken();
  const expiresAt = sessionExpiry(now);
  const familyId = options.familyId ?? randomUUID();
  await (options.tx ?? prisma).session.create({
    data: {
      tenantId: user.tenantId,
      userId: user.id,
      familyId,
      tokenHash: hashToken(refreshToken),
      expiresAt,
      userAgent: meta.userAgent?.slice(0, 255),
    },
  });
  return { refreshToken, expiresAt, familyId };
}

/**
 * Troca o refresh token por um novo (rotação). Devolve o usuário (papel e tenant
 * vindos do banco) para o controller emitir o access token.
 */
export async function rotateSession(refreshToken: string, meta: SessionMeta = {}, now = new Date()) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    include: { user: { select: { id: true, role: true, tenantId: true } } },
  });
  if (!session) throw invalidSession();

  if (session.revokedAt) {
    if (session.revokedReason !== 'ROTATED') throw invalidSession();
    if (now.getTime() - session.revokedAt.getTime() <= REUSE_GRACE_MS) throw concurrentRefresh();

    // Token rotacionado reapresentado fora da janela: possível roubo.
    await prisma.session.updateMany({
      where: { familyId: session.familyId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'REUSE_DETECTED' },
    });
    await audit({
      tenantId: session.tenantId,
      userId: session.userId,
      action: 'SESSAO_REUTILIZADA',
      entity: 'Session',
      entityId: session.id,
      metadata: { familyId: session.familyId },
    });
    throw new AppError(401, 'Sessão encerrada por segurança. Entre novamente.', {
      code: ErrorCodes.REFRESH_REUTILIZADO,
    });
  }

  if (session.expiresAt <= now) throw invalidSession();

  const issued = await prisma.$transaction(async (tx) => {
    // Só uma renovação vence: a condição revokedAt = null impede duas rotações
    // do mesmo token (a perdedora recebe 409 e tenta de novo).
    const { count } = await tx.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'ROTATED' },
    });
    if (count !== 1) throw concurrentRefresh();
    return createSession(
      { id: session.userId, tenantId: session.tenantId },
      { userAgent: meta.userAgent ?? session.userAgent ?? undefined },
      { familyId: session.familyId, now, tx }
    );
  });

  return { user: session.user, ...issued };
}

/** Logout: revoga a família do token (idempotente; token ausente ou inválido não é erro). */
export async function revokeSession(refreshToken: string | undefined, now = new Date()): Promise<void> {
  if (!refreshToken) return;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    select: { familyId: true },
  });
  if (!session) return;
  await prisma.session.updateMany({
    where: { familyId: session.familyId, revokedAt: null },
    data: { revokedAt: now, revokedReason: 'LOGOUT' },
  });
}

/**
 * Remove sessões vencidas há mais de SESSION_TTL_DAYS. As revogadas ficam até lá
 * para que o reuso de um token antigo ainda seja detectado.
 */
export async function purgeExpiredSessions(now = new Date()): Promise<number> {
  const limit = new Date(now.getTime() - env.SESSION_TTL_DAYS * DAY_MS);
  const { count } = await prisma.session.deleteMany({ where: { expiresAt: { lt: limit } } });
  return count;
}

export { audit as auditSecurityEvent };

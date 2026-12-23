import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { env } from '../../config/env';
import { comparePassword, hashPassword } from '../../shared/utils/password';
import { signAccessToken } from '../../shared/utils/jwt';
import type { ChangePasswordInput, LoginInput, RegisterInput } from './schemas';
import type { Prisma } from '@prisma/client';
import { appUrl, sendMail } from '../../shared/email/mailer';
import { consentRows } from '../account/terms';
import {
  auditSecurityEvent,
  createSession,
  hashToken,
  revokeSession,
  rotateSession,
  type SessionMeta,
} from './session';

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  tenantId: true,
} as const;

const INVALID_CREDENTIALS = 'Credenciais inválidas.';

/**
 * Hash usado quando o e-mail não existe: o bcrypt roda do mesmo jeito, então o
 * tempo de resposta não revela quais e-mails têm conta (enumeração por tempo).
 */
let dummyHash: Promise<string> | undefined;
function compareWithDummy(password: string): Promise<boolean> {
  dummyHash ??= hashPassword('senha-inexistente-para-equalizar-tempo-1');
  return dummyHash.then((h) => comparePassword(password, h));
}

/** Tenant do cadastro: o informado ou, na falta dele, o tenant público. */
async function resolveRegisterTenant(tenantId?: string): Promise<string> {
  const tenant = await prisma.tenant.findUnique({
    where: tenantId ? { id: tenantId } : { slug: env.PUBLIC_TENANT_SLUG },
    select: { id: true },
  });
  if (!tenant) throw new AppError(400, 'Tenant inválido.', { code: ErrorCodes.TENANT_INVALIDO });
  return tenant.id;
}

export async function register(rawInput: RegisterInput, ip?: string) {
  const invite = rawInput.inviteToken
    ? await prisma.tenantInvite.findUnique({ where: { tokenHash: hashToken(rawInput.inviteToken) } })
    : null;
  if (
    rawInput.inviteToken &&
    (!invite || invite.acceptedAt || invite.expiresAt <= new Date() || invite.email !== rawInput.email)
  ) {
    throw new AppError(400, 'Convite inválido, expirado ou enviado para outro e-mail.', {
      code: ErrorCodes.LINK_INVALIDO,
    });
  }
  const tenantId = invite ? invite.tenantId : await resolveRegisterTenant(rawInput.tenantId);
  const input = { ...rawInput, tenantId };

  // Em qualquer tenant: o login usa só e-mail e senha, então o mesmo e-mail em
  // duas clínicas impediria a pessoa de entrar nas duas.
  const exists = await prisma.user.findFirst({
    where: { email: input.email },
    select: { id: true },
  });
  if (exists) {
    throw new AppError(409, 'E-mail já cadastrado.', { code: ErrorCodes.EMAIL_JA_CADASTRADO });
  }

  const passwordHash = await hashPassword(input.password);

  // RF-001/RF-003: usuário e perfil nascem juntos (create aninhado = uma transação).
  // Sem o perfil, o paciente não conseguia solicitar nem listar consultas.
  const profile =
    input.role === 'PSYCHOLOGIST'
      ? {
          psychologistProfile: {
            create: {
              tenantId: input.tenantId,
              crp: input.crp as string,
              specialty: input.specialty,
              approach: input.approach,
              bio: input.bio,
              sessionPriceCents: input.sessionPriceCents,
              city: input.city,
              state: input.state,
              ageRange: input.ageRange,
              careNotes: input.careNotes,
            },
          },
        }
      : {
          patientProfile: {
            create: {
              tenantId: input.tenantId,
              phone: input.phone,
              birthDate: input.birthDate,
            },
          },
        };

  const createUser = (db: Prisma.TransactionClient | typeof prisma) => db.user.create({
    data: {
      tenantId: input.tenantId,
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      consents: { create: consentRows(input.tenantId, ip) },
      ...profile,
    },
    select: publicUserSelect,
  });
  if (!invite) return createUser(prisma);
  return prisma.$transaction(async (tx) => {
    // Uso único mesmo com dois cadastros simultâneos.
    const { count } = await tx.tenantInvite.updateMany({
      where: { id: invite.id, acceptedAt: null },
      data: { acceptedAt: new Date() },
    });
    if (count !== 1) throw new AppError(400, 'Convite já utilizado.', { code: ErrorCodes.LINK_INVALIDO });
    return createUser(tx);
  });
}

export async function me(tenantId: string, userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: publicUserSelect,
  });
  if (!user) throw new AppError(404, 'Usuário não encontrado.');
  return user;
}

/** 429 com o tempo que falta, em minutos (arredondado para cima). */
function lockedError(lockedUntil: Date, now: Date): AppError {
  const seconds = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 1000));
  const minutes = Math.ceil(seconds / 60);
  return new AppError(
    429,
    `Muitas tentativas de login. Tente novamente em ${minutes} minuto${minutes > 1 ? 's' : ''}.`,
    { code: ErrorCodes.LOGIN_BLOQUEADO, details: { retryAfterSeconds: seconds } }
  );
}

/**
 * RNE-023: conta mais uma tentativa errada. Ao chegar em LOGIN_MAX_ATTEMPTS a
 * conta fica bloqueada por LOGIN_LOCK_MINUTES e o contador volta a zero.
 * Devolve o erro a lançar (401 comum ou 429 se acabou de bloquear).
 */
async function registerFailedLogin(
  user: { id: string; tenantId: string },
  now: Date
): Promise<AppError> {
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: { increment: 1 } },
    select: { failedLoginAttempts: true },
  });
  if ((updated?.failedLoginAttempts ?? 0) < env.LOGIN_MAX_ATTEMPTS) {
    return new AppError(401, INVALID_CREDENTIALS, { code: ErrorCodes.CREDENCIAIS_INVALIDAS });
  }
  const lockedUntil = new Date(now.getTime() + env.LOGIN_LOCK_MINUTES * 60_000);
  const blocked = await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil },
    select: { email: true },
  });
  // Sem await: o tempo do provedor de e-mail não atrasa a resposta. sendMail nunca lança.
  if (blocked?.email) {
    void sendMail({
      to: blocked.email,
      subject: 'Acesso ao PsiApp bloqueado temporariamente',
      text: `Houve ${env.LOGIN_MAX_ATTEMPTS} tentativas de senha errada na sua conta. O acesso volta em ${env.LOGIN_LOCK_MINUTES} minutos.\n\nSe não foi você, crie uma nova senha em ${appUrl()}/forgot-password.`,
    });
  }
  await auditSecurityEvent({
    tenantId: user.tenantId,
    userId: user.id,
    action: 'LOGIN_BLOQUEADO',
    entity: 'User',
    entityId: user.id,
    metadata: { lockedUntil: lockedUntil.toISOString(), attempts: env.LOGIN_MAX_ATTEMPTS },
  });
  return lockedError(lockedUntil, now);
}

/**
 * Login (RF-002). Devolve o refresh token só para o controller colocar no
 * cookie httpOnly; ele nunca vai no corpo da resposta.
 */
export async function login(input: LoginInput, meta: SessionMeta = {}, now = new Date()) {
  // O e-mail é único por tenant. Sem tenantId informado, só seguimos quando
  // existe exatamente um usuário com o e-mail; caso contrário a resposta é a
  // mesma de credencial inválida, para não revelar quais e-mails existem.
  const candidates = await prisma.user.findMany({
    where: { email: input.email, ...(input.tenantId ? { tenantId: input.tenantId } : {}) },
    take: 2,
  });
  if (candidates.length !== 1) {
    await compareWithDummy(input.password);
    throw new AppError(401, INVALID_CREDENTIALS, { code: ErrorCodes.CREDENCIAIS_INVALIDAS });
  }
  const user = candidates[0];

  // Conta bloqueada: recusa sem nem conferir a senha (RNE-023).
  if (user.lockedUntil && user.lockedUntil > now) {
    throw lockedError(user.lockedUntil, now);
  }

  const ok = await comparePassword(input.password, user.passwordHash);
  if (!ok) {
    const error = await registerFailedLogin(user, now);
    await auditSecurityEvent({
      tenantId: user.tenantId,
      userId: user.id,
      action: 'LOGIN_FALHA',
      entity: 'User',
      entityId: user.id,
      metadata: { userAgent: meta.userAgent?.slice(0, 120) ?? null },
    });
    throw error;
  }

  if (user.failedLoginAttempts > 0 || user.lockedUntil) {
    await prisma.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  }

  const session = await createSession(user, meta, { now });
  await auditSecurityEvent({
    tenantId: user.tenantId,
    userId: user.id,
    action: 'LOGIN_SUCESSO',
    entity: 'Session',
    entityId: session.familyId,
    metadata: { userAgent: meta.userAgent?.slice(0, 120) ?? null },
  });
  const payload = { sub: user.id, role: user.role, tenantId: user.tenantId, sid: session.familyId };
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    },
    accessToken: signAccessToken(payload),
    refreshToken: session.refreshToken,
    refreshExpiresAt: session.expiresAt,
  };
}

/**
 * Renovação (rotação). Papel e tenant vêm do banco: mudança de papel passa a
 * valer na próxima renovação e usuário removido perde as sessões (cascade).
 */
export async function refresh(refreshToken: string | undefined, meta: SessionMeta = {}, now = new Date()) {
  if (!refreshToken) {
    throw new AppError(401, 'Sessão não encontrada. Entre novamente.', {
      code: ErrorCodes.TOKEN_INVALIDO,
    });
  }
  const rotated = await rotateSession(refreshToken, meta, now);
  const { user } = rotated;
  return {
    accessToken: signAccessToken({
      sub: user.id,
      role: user.role,
      tenantId: user.tenantId,
      sid: rotated.familyId,
    }),
    refreshToken: rotated.refreshToken,
    refreshExpiresAt: rotated.expiresAt,
  };
}

/** Logout no servidor: revoga a sessão do cookie (idempotente). */
export async function logout(refreshToken: string | undefined): Promise<void> {
  await revokeSession(refreshToken);
}

/**
 * Confere a senha de quem já está logado (troca de senha, exclusão da conta).
 * Erro conta como tentativa de login errada (RNE-023), para não virar atalho de
 * força bruta.
 */
export async function confirmPassword(tenantId: string, userId: string, password: string, now = new Date()) {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: { id: true, tenantId: true, passwordHash: true, lockedUntil: true },
  });
  if (!user) throw new AppError(401, 'Não autenticado.');
  if (user.lockedUntil && user.lockedUntil > now) throw lockedError(user.lockedUntil, now);
  if (!(await comparePassword(password, user.passwordHash))) {
    const error = await registerFailedLogin(user, now);
    throw error.statusCode === 401
      ? new AppError(400, 'Senha atual incorreta.', { code: ErrorCodes.SENHA_ATUAL_INCORRETA })
      : error;
  }
  return user;
}

/**
 * Troca de senha (usuário autenticado). Confere a senha atual, grava o novo hash
 * e revoga todas as outras sessões do usuário (outros aparelhos saem na hora; a
 * sessão atual continua).
 */
export async function changePassword(
  tenantId: string,
  userId: string,
  currentFamilyId: string,
  input: ChangePasswordInput,
  now = new Date()
): Promise<{ revokedSessions: number }> {
  const user = await confirmPassword(tenantId, userId, input.currentPassword, now);

  const passwordHash = await hashPassword(input.newPassword);
  const { count } = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    });
    return tx.session.updateMany({
      where: { userId: user.id, revokedAt: null, familyId: { not: currentFamilyId } },
      data: { revokedAt: now, revokedReason: 'LOGOUT' },
    });
  });

  await auditSecurityEvent({
    tenantId,
    userId,
    action: 'SENHA_ALTERADA',
    entity: 'User',
    entityId: userId,
    metadata: { revokedSessions: count },
  });
  return { revokedSessions: count };
}

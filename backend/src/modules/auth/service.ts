import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { env } from '../../config/env';
import { comparePassword, hashPassword } from '../../shared/utils/password';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../../shared/utils/jwt';
import type { LoginInput, RegisterInput } from './schemas';

const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  tenantId: true,
} as const;

const INVALID_CREDENTIALS = 'Credenciais inválidas.';

/** Tenant do cadastro: o informado ou, na falta dele, o tenant público. */
async function resolveRegisterTenant(tenantId?: string): Promise<string> {
  const tenant = await prisma.tenant.findUnique({
    where: tenantId ? { id: tenantId } : { slug: env.PUBLIC_TENANT_SLUG },
    select: { id: true },
  });
  if (!tenant) throw new AppError(400, 'Tenant inválido.', { code: ErrorCodes.TENANT_INVALIDO });
  return tenant.id;
}

export async function register(rawInput: RegisterInput) {
  const tenantId = await resolveRegisterTenant(rawInput.tenantId);
  const input = { ...rawInput, tenantId };

  const exists = await prisma.user.findFirst({
    where: { email: input.email, tenantId },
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

  return prisma.user.create({
    data: {
      tenantId: input.tenantId,
      name: input.name,
      email: input.email,
      passwordHash,
      role: input.role,
      ...profile,
    },
    select: publicUserSelect,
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

export async function login(input: LoginInput) {
  // O e-mail é único por tenant. Sem tenantId informado, só seguimos quando
  // existe exatamente um usuário com o e-mail; caso contrário a resposta é a
  // mesma de credencial inválida, para não revelar quais e-mails existem.
  const candidates = await prisma.user.findMany({
    where: { email: input.email, ...(input.tenantId ? { tenantId: input.tenantId } : {}) },
    take: 2,
  });
  if (candidates.length !== 1) {
    throw new AppError(401, INVALID_CREDENTIALS, { code: ErrorCodes.CREDENCIAIS_INVALIDAS });
  }
  const user = candidates[0];

  const ok = await comparePassword(input.password, user.passwordHash);
  if (!ok) {
    throw new AppError(401, INVALID_CREDENTIALS, { code: ErrorCodes.CREDENCIAIS_INVALIDAS });
  }

  const payload = { sub: user.id, role: user.role, tenantId: user.tenantId };
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      tenantId: user.tenantId,
    },
    accessToken: signAccessToken(payload),
    refreshToken: signRefreshToken(payload),
  };
}

export async function refresh(refreshToken: string) {
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw new AppError(401, 'Refresh token inválido ou expirado.', { code: ErrorCodes.TOKEN_INVALIDO });
  }

  // Papel e tenant vêm do banco: usuário removido não renova sessão e mudança
  // de papel passa a valer no próximo refresh.
  const user = await prisma.user.findFirst({
    where: { id: payload.sub, tenantId: payload.tenantId },
    select: { id: true, role: true, tenantId: true },
  });
  if (!user) {
    throw new AppError(401, 'Refresh token inválido ou expirado.', { code: ErrorCodes.TOKEN_INVALIDO });
  }

  const next = { sub: user.id, role: user.role, tenantId: user.tenantId };
  return {
    accessToken: signAccessToken(next),
    refreshToken: signRefreshToken(next),
  };
}

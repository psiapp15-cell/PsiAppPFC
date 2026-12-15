import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import * as authService from '../src/modules/auth/service';
import {
  REUSE_GRACE_MS,
  createSession,
  hashToken,
  purgeExpiredSessions,
  revokeSession,
  rotateSession,
} from '../src/modules/auth/session';
import { hashPassword } from '../src/shared/utils/password';
import { verifyAccessToken } from '../src/shared/utils/jwt';

/**
 * Etapa 3, item 1: sessão segura (RF-002) e bloqueio de login (RNE-023).
 * Prisma simulado; a validação com banco real fica no `npm run test:neon`.
 */

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-13T12:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;

function session(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    tenantId: 't1',
    userId: 'u1',
    familyId: 'fam-1',
    tokenHash: 'hash',
    expiresAt: new Date(NOW.getTime() + 3 * DAY),
    revokedAt: null as Date | null,
    revokedReason: null as string | null,
    userAgent: 'Chrome',
    createdAt: new Date(NOW.getTime() - DAY),
    user: { id: 'u1', role: 'PATIENT', tenantId: 't1' },
    ...overrides,
  };
}

describe('sessão: criação', () => {
  it('guarda só o hash SHA-256 do token, com validade de 7 dias e família nova', async () => {
    const issued = await createSession({ id: 'u1', tenantId: 't1' }, { userAgent: 'Firefox' }, { now: NOW });

    expect(issued.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/); // 32 bytes em base64url
    const data = db.session.create.mock.calls[0][0].data;
    expect(data.tokenHash).toBe(hashToken(issued.refreshToken));
    expect(data.tokenHash).not.toContain(issued.refreshToken);
    expect(JSON.stringify(data)).not.toContain(issued.refreshToken);
    expect(data.expiresAt).toEqual(new Date(NOW.getTime() + 7 * DAY));
    expect(data.familyId).toMatch(/^[0-9a-f-]{36}$/);
    expect(data).toMatchObject({ tenantId: 't1', userId: 'u1', userAgent: 'Firefox' });
  });

  it('dois logins geram tokens diferentes', async () => {
    const a = await createSession({ id: 'u1', tenantId: 't1' });
    const b = await createSession({ id: 'u1', tenantId: 't1' });
    expect(a.refreshToken).not.toBe(b.refreshToken);
  });
});

describe('sessão: rotação', () => {
  it('revoga a atual (ROTATED) e cria a próxima na mesma família', async () => {
    db.session.findUnique.mockResolvedValue(session());
    db.session.updateMany.mockResolvedValue({ count: 1 });

    const res = await rotateSession('token-antigo', {}, NOW);

    expect(db.session.findUnique.mock.calls[0][0].where).toEqual({ tokenHash: hashToken('token-antigo') });
    expect(db.session.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 's1', revokedAt: null },
      data: { revokedAt: NOW, revokedReason: 'ROTATED' },
    });
    const created = db.session.create.mock.calls[0][0].data;
    expect(created.familyId).toBe('fam-1');
    expect(created.tokenHash).toBe(hashToken(res.refreshToken));
    expect(res.refreshToken).not.toBe('token-antigo');
    expect(res.user).toEqual({ id: 'u1', role: 'PATIENT', tenantId: 't1' });
  });

  it('token desconhecido → 401 TOKEN_INVALIDO', async () => {
    db.session.findUnique.mockResolvedValue(null);
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({
      statusCode: 401,
      code: 'TOKEN_INVALIDO',
    });
  });

  it('sessão vencida → 401 e nada é criado', async () => {
    db.session.findUnique.mockResolvedValue(session({ expiresAt: new Date(NOW.getTime() - 1) }));
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({ statusCode: 401 });
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('sessão encerrada por logout → 401 TOKEN_INVALIDO, sem revogar a família', async () => {
    db.session.findUnique.mockResolvedValue(
      session({ revokedAt: new Date(NOW.getTime() - DAY), revokedReason: 'LOGOUT' })
    );
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({ code: 'TOKEN_INVALIDO' });
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });

  it('token rotacionado há poucos segundos (outra aba) → 409 REFRESH_CONCORRENTE, sem revogar nada', async () => {
    db.session.findUnique.mockResolvedValue(
      session({ revokedAt: new Date(NOW.getTime() - 5_000), revokedReason: 'ROTATED' })
    );
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({
      statusCode: 409,
      code: 'REFRESH_CONCORRENTE',
    });
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });

  it('token rotacionado reapresentado depois da janela → revoga a família e registra auditoria', async () => {
    db.session.findUnique.mockResolvedValue(
      session({ revokedAt: new Date(NOW.getTime() - REUSE_GRACE_MS - 1), revokedReason: 'ROTATED' })
    );
    db.session.updateMany.mockResolvedValue({ count: 1 });

    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({
      statusCode: 401,
      code: 'REFRESH_REUTILIZADO',
    });
    expect(db.session.updateMany.mock.calls[0][0]).toEqual({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: NOW, revokedReason: 'REUSE_DETECTED' },
    });
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'SESSAO_REUTILIZADA',
      userId: 'u1',
      tenantId: 't1',
    });
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('falha na auditoria não muda a resposta de reuso', async () => {
    db.session.findUnique.mockResolvedValue(
      session({ revokedAt: new Date(NOW.getTime() - DAY), revokedReason: 'ROTATED' })
    );
    db.session.updateMany.mockResolvedValue({ count: 2 });
    db.auditLog.create.mockRejectedValue(new Error('banco fora'));
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({ code: 'REFRESH_REUTILIZADO' });
  });

  it('duas renovações do mesmo token ao mesmo tempo: a perdedora recebe 409 e não cria sessão', async () => {
    db.session.findUnique.mockResolvedValue(session());
    db.session.updateMany.mockResolvedValue({ count: 0 });
    await expect(rotateSession('x', {}, NOW)).rejects.toMatchObject({
      statusCode: 409,
      code: 'REFRESH_CONCORRENTE',
    });
    expect(db.session.create).not.toHaveBeenCalled();
  });
});

describe('sessão: renovação no service', () => {
  it('sem cookie → 401', async () => {
    await expect(authService.refresh(undefined)).rejects.toMatchObject({ statusCode: 401 });
    expect(db.session.findUnique).not.toHaveBeenCalled();
  });

  it('emite access token com papel e tenant vindos do banco', async () => {
    db.session.findUnique.mockResolvedValue(
      session({ user: { id: 'u1', role: 'PSYCHOLOGIST', tenantId: 't1' } })
    );
    db.session.updateMany.mockResolvedValue({ count: 1 });
    const res = await authService.refresh('token', {}, NOW);
    expect(verifyAccessToken(res.accessToken)).toEqual({
      sub: 'u1',
      role: 'PSYCHOLOGIST',
      tenantId: 't1',
      sid: 'fam-1',
    });
    expect(res.refreshToken).toBeTruthy();
  });
});

describe('sessão: logout e limpeza', () => {
  it('logout revoga a família do token (LOGOUT)', async () => {
    db.session.findUnique.mockResolvedValue({ familyId: 'fam-1' });
    db.session.updateMany.mockResolvedValue({ count: 1 });
    await revokeSession('token', NOW);
    expect(db.session.updateMany.mock.calls[0][0]).toEqual({
      where: { familyId: 'fam-1', revokedAt: null },
      data: { revokedAt: NOW, revokedReason: 'LOGOUT' },
    });
  });

  it('logout sem cookie ou com token desconhecido não é erro', async () => {
    await expect(revokeSession(undefined)).resolves.toBeUndefined();
    expect(db.session.findUnique).not.toHaveBeenCalled();
    db.session.findUnique.mockResolvedValue(null);
    await expect(revokeSession('x')).resolves.toBeUndefined();
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });

  it('rotina apaga sessões vencidas há mais de 7 dias (as revogadas recentes ficam para detectar reuso)', async () => {
    db.session.deleteMany.mockResolvedValue({ count: 3 });
    expect(await purgeExpiredSessions(NOW)).toBe(3);
    expect(db.session.deleteMany.mock.calls[0][0]).toEqual({
      where: { expiresAt: { lt: new Date(NOW.getTime() - 7 * DAY) } },
    });
  });
});

describe('bloqueio de login (RNE-023)', () => {
  async function user(overrides: Record<string, unknown> = {}) {
    return {
      id: 'u1',
      name: 'Ana',
      email: 'ana@ex.com',
      role: 'PATIENT',
      tenantId: 't1',
      passwordHash: await hashPassword('senha1234'),
      failedLoginAttempts: 0,
      lockedUntil: null as Date | null,
      ...overrides,
    };
  }
  const login = (password: string) => authService.login({ email: 'ana@ex.com', password }, {}, NOW);

  it('senha errada soma uma tentativa e responde 401 enquanto não chega a 5', async () => {
    db.user.findMany.mockResolvedValue([await user()]);
    db.user.update.mockResolvedValue({ failedLoginAttempts: 4 });

    await expect(login('errada123')).rejects.toMatchObject({
      statusCode: 401,
      code: 'CREDENCIAIS_INVALIDAS',
    });
    expect(db.user.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'u1' },
      data: { failedLoginAttempts: { increment: 1 } },
    });
    expect(db.user.update).toHaveBeenCalledTimes(1);
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('5ª senha errada bloqueia por 15 minutos, zera o contador, audita e responde 429', async () => {
    db.user.findMany.mockResolvedValue([await user({ failedLoginAttempts: 4 })]);
    db.user.update.mockResolvedValueOnce({ failedLoginAttempts: 5 }).mockResolvedValueOnce({});

    const err = await login('errada123').catch((e) => e);

    expect(err).toMatchObject({
      statusCode: 429,
      code: 'LOGIN_BLOQUEADO',
      details: { retryAfterSeconds: 15 * 60 },
    });
    expect(err.message).toContain('15 minutos');
    expect(db.user.update.mock.calls[1][0].data).toEqual({
      failedLoginAttempts: 0,
      lockedUntil: new Date(NOW.getTime() + 15 * 60_000),
    });
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({
      action: 'LOGIN_BLOQUEADO',
      userId: 'u1',
    });
  });

  it('conta bloqueada recusa até a senha certa, sem abrir sessão', async () => {
    db.user.findMany.mockResolvedValue([
      await user({ lockedUntil: new Date(NOW.getTime() + 61_000) }),
    ]);
    const err = await login('senha1234').catch((e) => e);
    expect(err).toMatchObject({ statusCode: 429, code: 'LOGIN_BLOQUEADO' });
    expect(err.message).toContain('2 minutos');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.session.create).not.toHaveBeenCalled();
  });

  it('bloqueio vencido: senha certa entra e limpa o bloqueio', async () => {
    db.user.findMany.mockResolvedValue([
      await user({ lockedUntil: new Date(NOW.getTime() - 1), failedLoginAttempts: 0 }),
    ]);
    const res = await login('senha1234');
    expect(res.accessToken).toBeTruthy();
    expect(db.user.update.mock.calls[0][0]).toEqual({
      where: { id: 'u1' },
      data: { failedLoginAttempts: 0, lockedUntil: null },
    });
  });

  it('login certo depois de erros zera o contador', async () => {
    db.user.findMany.mockResolvedValue([await user({ failedLoginAttempts: 3 })]);
    await login('senha1234');
    expect(db.user.update.mock.calls[0][0].data).toEqual({ failedLoginAttempts: 0, lockedUntil: null });
  });

  it('login certo sem erros anteriores não grava nada no usuário', async () => {
    db.user.findMany.mockResolvedValue([await user()]);
    await login('senha1234');
    expect(db.user.update).not.toHaveBeenCalled();
  });
});

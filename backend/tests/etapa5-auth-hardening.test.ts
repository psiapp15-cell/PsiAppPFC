import './nest-app';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import * as authService from '../src/modules/auth/service';
import * as password from '../src/shared/utils/password';
import { hashPassword } from '../src/shared/utils/password';
import { changePasswordSchema, loginSchema, registerSchema } from '../src/modules/auth/schemas';
import { signAccessToken } from '../src/shared/utils/jwt';

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-15T12:00:00.000Z');

async function userRow(plain = 'senhaCerta1') {
  return {
    id: 'u1',
    tenantId: 't1',
    name: 'Camila',
    email: 'c@x.com',
    role: 'PATIENT',
    passwordHash: await hashPassword(plain),
    failedLoginAttempts: 0,
    lockedUntil: null,
  };
}

describe('login: endurecimento', () => {
  it('e-mail inexistente também roda o bcrypt (sem diferença de tempo)', async () => {
    const spy = vi.spyOn(password, 'comparePassword');
    db.user.findMany.mockResolvedValue([]);
    await expect(authService.login({ email: 'nao@existe.com', password: 'x' }, {}, NOW)).rejects.toMatchObject({
      statusCode: 401,
      code: 'CREDENCIAIS_INVALIDAS',
    });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('senha errada gera auditoria LOGIN_FALHA sem a senha', async () => {
    db.user.findMany.mockResolvedValue([await userRow()]);
    db.user.update.mockResolvedValue({ failedLoginAttempts: 1 });
    db.auditLog.create.mockResolvedValue({});
    await expect(authService.login({ email: 'c@x.com', password: 'errada99' }, {}, NOW)).rejects.toMatchObject({
      statusCode: 401,
    });
    const log = db.auditLog.create.mock.calls[0][0].data;
    expect(log.action).toBe('LOGIN_FALHA');
    expect(JSON.stringify(log)).not.toContain('errada99');
  });

  it('login certo gera auditoria LOGIN_SUCESSO e token com sid', async () => {
    db.user.findMany.mockResolvedValue([await userRow()]);
    db.session.create.mockResolvedValue({});
    db.auditLog.create.mockResolvedValue({});
    const res = await authService.login({ email: 'c@x.com', password: 'senhaCerta1' }, {}, NOW);
    expect(db.auditLog.create.mock.calls[0][0].data.action).toBe('LOGIN_SUCESSO');
    const sid = db.session.create.mock.calls[0][0].data.familyId;
    const claims = JSON.parse(Buffer.from(res.accessToken.split('.')[1], 'base64url').toString());
    expect(claims.sid).toBe(sid);
    expect(JSON.stringify(db.auditLog.create.mock.calls)).not.toContain(res.refreshToken);
  });

  it('senha acima de 72 caracteres é recusada antes do bcrypt', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x'.repeat(73) }).success).toBe(false);
    expect(
      registerSchema.safeParse({ name: 'Ana', email: 'a@b.com', password: 'a1'.repeat(37) }).success
    ).toBe(false);
  });
});

describe('troca de senha', () => {
  it('exige nova senha forte e diferente da atual', () => {
    expect(changePasswordSchema.safeParse({ currentPassword: 'a', newPassword: 'curta1' }).success).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'senha1234', newPassword: 'senha1234' }).success
    ).toBe(false);
    expect(
      changePasswordSchema.safeParse({ currentPassword: 'x', newPassword: 'novaSenha9', role: 'ADMIN' }).success
    ).toBe(false);
  });

  it('senha atual errada → 400 e conta como tentativa errada', async () => {
    db.user.findFirst.mockResolvedValue(await userRow());
    db.user.update.mockResolvedValue({ failedLoginAttempts: 1 });
    db.auditLog.create.mockResolvedValue({});
    await expect(
      authService.changePassword('t1', 'u1', 'fam1', { currentPassword: 'errada1', newPassword: 'novaSenha9' }, NOW)
    ).rejects.toMatchObject({ statusCode: 400, code: 'SENHA_ATUAL_INCORRETA' });
    expect(db.user.update.mock.calls[0][0].data).toEqual({ failedLoginAttempts: { increment: 1 } });
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });

  it('conta bloqueada não troca senha', async () => {
    db.user.findFirst.mockResolvedValue({ ...(await userRow()), lockedUntil: new Date(NOW.getTime() + 60_000) });
    await expect(
      authService.changePassword('t1', 'u1', 'fam1', { currentPassword: 'senhaCerta1', newPassword: 'novaSenha9' }, NOW)
    ).rejects.toMatchObject({ statusCode: 429 });
  });

  it('troca o hash, revoga as OUTRAS sessões e audita', async () => {
    db.user.findFirst.mockResolvedValue(await userRow());
    db.user.update.mockResolvedValue({});
    db.session.updateMany.mockResolvedValue({ count: 2 });
    db.auditLog.create.mockResolvedValue({});

    const res = await authService.changePassword(
      't1',
      'u1',
      'fam-atual',
      { currentPassword: 'senhaCerta1', newPassword: 'novaSenha9' },
      NOW
    );

    expect(res).toEqual({ revokedSessions: 2 });
    const newHash = db.user.update.mock.calls[0][0].data.passwordHash;
    expect(newHash).not.toContain('novaSenha9');
    expect(await password.comparePassword('novaSenha9', newHash)).toBe(true);
    expect(db.session.updateMany.mock.calls[0][0].where).toEqual({
      userId: 'u1',
      revokedAt: null,
      familyId: { not: 'fam-atual' },
    });
    expect(db.auditLog.create.mock.calls[0][0].data.action).toBe('SENHA_ALTERADA');
  });

  it('HTTP: exige autenticação', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/password')
      .send({ currentPassword: 'a', newPassword: 'novaSenha9' });
    expect(res.status).toBe(401);
  });

  it('HTTP: usa o usuário e a sessão do token', async () => {
    const token = signAccessToken({ sid: 'fam-x', sub: 'u1', role: 'PATIENT', tenantId: 't1' });
    db.user.findFirst.mockResolvedValue(await userRow());
    db.user.update.mockResolvedValue({});
    db.session.updateMany.mockResolvedValue({ count: 0 });
    db.auditLog.create.mockResolvedValue({});
    const res = await request(app.getHttpServer())
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${token}`)
      .send({ currentPassword: 'senhaCerta1', newPassword: 'novaSenha9' });
    expect(res.status).toBe(200);
    expect(db.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u1', tenantId: 't1' });
    expect(db.session.updateMany.mock.calls[0][0].where.familyId).toEqual({ not: 'fam-x' });
  });
});

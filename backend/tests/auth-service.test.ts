import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import * as authService from '../src/modules/auth/service';
import { registerSchema } from '../src/modules/auth/schemas';
import { hashPassword } from '../src/shared/utils/password';
import { signAccessToken, signRefreshToken } from '../src/shared/utils/jwt';

const db = prisma as unknown as PrismaMock;

const patientInput = registerSchema.parse({
  tenantId: 't1',
  name: 'Camila',
  email: 'Camila@Ex.com',
  password: 'senha1234',
});

describe('cadastro: validação (schema)', () => {
  it('normaliza e-mail e assume papel PATIENT', () => {
    expect(patientInput.email).toBe('camila@ex.com');
    expect(patientInput.role).toBe('PATIENT');
  });

  it('recusa papel ADMIN no cadastro público', () => {
    const r = registerSchema.safeParse({ ...patientInput, role: 'ADMIN' });
    expect(r.success).toBe(false);
  });

  it('exige CRP válido para psicólogo', () => {
    expect(registerSchema.safeParse({ ...patientInput, role: 'PSYCHOLOGIST' }).success).toBe(false);
    expect(
      registerSchema.safeParse({ ...patientInput, role: 'PSYCHOLOGIST', crp: 'abc' }).success
    ).toBe(false);
    expect(
      registerSchema.safeParse({ ...patientInput, role: 'PSYCHOLOGIST', crp: 'CRP 06/123456' })
        .success
    ).toBe(true);
  });

  it('exige senha com 8+ caracteres, letras e números', () => {
    expect(registerSchema.safeParse({ ...patientInput, password: '123456' }).success).toBe(false);
    expect(registerSchema.safeParse({ ...patientInput, password: 'somenteletras' }).success).toBe(
      false
    );
  });

  it('recusa menor de 18 anos quando a data de nascimento é informada', () => {
    const minor = new Date();
    minor.setFullYear(minor.getFullYear() - 17);
    expect(registerSchema.safeParse({ ...patientInput, birthDate: minor }).success).toBe(false);
  });

  it('recusa campos não declarados', () => {
    expect(registerSchema.safeParse({ ...patientInput, isAdmin: true }).success).toBe(false);
  });
});

describe('cadastro: service', () => {
  it('cria usuário com hash bcrypt e perfil de paciente na mesma operação', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't1' });
    db.user.findFirst.mockResolvedValue(null);
    db.user.create.mockResolvedValue({ id: 'u1', email: 'camila@ex.com' });

    await authService.register(patientInput);

    const data = db.user.create.mock.calls[0][0].data;
    expect(data.passwordHash).not.toBe('senha1234');
    expect(data.passwordHash.startsWith('$2')).toBe(true);
    expect(data.role).toBe('PATIENT');
    expect(data.patientProfile).toEqual({
      create: { tenantId: 't1', phone: undefined, birthDate: undefined },
    });
    expect(data.psychologistProfile).toBeUndefined();
  });

  it('cria perfil profissional para psicólogo', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't1' });
    db.user.findFirst.mockResolvedValue(null);
    db.user.create.mockResolvedValue({ id: 'u2' });

    await authService.register(
      registerSchema.parse({ ...patientInput, role: 'PSYCHOLOGIST', crp: '06/123456' })
    );

    const data = db.user.create.mock.calls[0][0].data;
    expect(data.psychologistProfile.create).toMatchObject({ tenantId: 't1', crp: '06/123456' });
    expect(data.patientProfile).toBeUndefined();
  });

  it('tenant inexistente → 400', async () => {
    db.tenant.findUnique.mockResolvedValue(null);
    await expect(authService.register(patientInput)).rejects.toMatchObject({ statusCode: 400 });
  });

  it('e-mail já cadastrado no tenant → 409', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't1' });
    db.user.findFirst.mockResolvedValue({ id: 'existing' });
    await expect(authService.register(patientInput)).rejects.toMatchObject({ statusCode: 409 });
  });
});

describe('login', () => {
  async function user(overrides = {}) {
    return {
      id: 'u1',
      name: 'Ana',
      email: 'ana@ex.com',
      role: 'PATIENT',
      tenantId: 't1',
      passwordHash: await hashPassword('senha1234'),
      ...overrides,
    };
  }

  it('retorna tokens com credencial válida', async () => {
    db.user.findMany.mockResolvedValue([await user()]);
    const res = await authService.login({ email: 'ana@ex.com', password: 'senha1234' });
    expect(res.user.email).toBe('ana@ex.com');
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBeTruthy();
  });

  it('senha incorreta → 401', async () => {
    db.user.findMany.mockResolvedValue([await user()]);
    await expect(
      authService.login({ email: 'ana@ex.com', password: 'errada123' })
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('usuário inexistente → 401', async () => {
    db.user.findMany.mockResolvedValue([]);
    await expect(
      authService.login({ email: 'nao@existe.com', password: 'senha1234' })
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('mesmo e-mail em dois tenants sem tenantId → 401 genérico (não escolhe um ao acaso)', async () => {
    db.user.findMany.mockResolvedValue([await user(), await user({ id: 'u9', tenantId: 't2' })]);
    await expect(
      authService.login({ email: 'ana@ex.com', password: 'senha1234' })
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it('filtra pelo tenant quando informado', async () => {
    db.user.findMany.mockResolvedValue([await user()]);
    await authService.login({ email: 'ana@ex.com', password: 'senha1234', tenantId: 't1' });
    expect(db.user.findMany.mock.calls[0][0].where).toEqual({ email: 'ana@ex.com', tenantId: 't1' });
  });
});

describe('renovação de token', () => {
  const identity = { sub: 'u1', role: 'PATIENT', tenantId: 't1' };

  it('gera par novo com papel atualizado do banco', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u1', role: 'PSYCHOLOGIST', tenantId: 't1' });
    const res = await authService.refresh(signRefreshToken(identity));
    expect(res.accessToken).toBeTruthy();
    expect(res.refreshToken).toBeTruthy();
  });

  it('token inválido → 401', async () => {
    await expect(authService.refresh('token.invalido')).rejects.toMatchObject({ statusCode: 401 });
  });

  it('access token usado como refresh → 401', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u1', role: 'PATIENT', tenantId: 't1' });
    await expect(authService.refresh(signAccessToken(identity))).rejects.toMatchObject({
      statusCode: 401,
    });
  });

  it('usuário removido → 401', async () => {
    db.user.findFirst.mockResolvedValue(null);
    await expect(authService.refresh(signRefreshToken(identity))).rejects.toMatchObject({
      statusCode: 401,
    });
  });
});

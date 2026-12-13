import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { hashPassword } from '../src/shared/utils/password';
import { hashToken, REUSE_GRACE_MS } from '../src/modules/auth/session';

/**
 * Etapa 3, item 1: refresh em cookie httpOnly, rotação, logout no servidor,
 * bloqueio de login e CORS com credenciais (rotas HTTP, Prisma simulado).
 */

const db = prisma as unknown as PrismaMock;
const http = () => request(app.getHttpServer());

function cookies(res: request.Response): string[] {
  const raw = res.headers['set-cookie'] as unknown;
  return Array.isArray(raw) ? (raw as string[]) : raw ? [String(raw)] : [];
}

function refreshCookie(res: request.Response): string | undefined {
  return cookies(res).find((c) => c.startsWith('psiapp_refresh='));
}

function cookieValue(cookie: string): string {
  return cookie.split(';')[0].slice('psiapp_refresh='.length);
}

function activeSession(overrides: Record<string, unknown> = {}) {
  return {
    id: 's1',
    tenantId: 't1',
    userId: 'u1',
    familyId: 'fam-1',
    tokenHash: 'h',
    expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
    revokedAt: null,
    revokedReason: null,
    userAgent: null,
    createdAt: new Date(),
    user: { id: 'u1', role: 'PATIENT', tenantId: 't1' },
    ...overrides,
  };
}

async function mockUser(overrides: Record<string, unknown> = {}) {
  db.user.findMany.mockResolvedValue([
    {
      id: 'u1',
      name: 'Camila',
      email: 'camila@ex.com',
      role: 'PATIENT',
      tenantId: 't1',
      passwordHash: await hashPassword('senha1234'),
      failedLoginAttempts: 0,
      lockedUntil: null,
      ...overrides,
    },
  ]);
}

describe('POST /api/auth/login', () => {
  it('devolve { user, accessToken } e o refresh SÓ no cookie httpOnly/SameSite=Strict de /api/auth', async () => {
    await mockUser();
    const res = await http()
      .post('/api/auth/login')
      .set('User-Agent', 'vitest')
      .send({ email: 'camila@ex.com', password: 'senha1234' });

    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['accessToken', 'user']);
    expect(res.body.refreshToken).toBeUndefined();

    const cookie = refreshCookie(res);
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/Expires=/);
    // Em desenvolvimento/teste o padrão é sem Secure (http://localhost).
    expect(cookie).not.toMatch(/Secure/);

    // No banco vai o hash do valor do cookie, nunca o valor.
    const data = db.session.create.mock.calls[0][0].data;
    expect(data.tokenHash).toBe(hashToken(cookieValue(cookie!)));
    expect(data.userAgent).toBe('vitest');
  });

  it('body inválido continua 400', async () => {
    const res = await http().post('/api/auth/login').send({ email: 'x' });
    expect(res.status).toBe(400);
    expect(refreshCookie(res)).toBeUndefined();
  });

  it('conta bloqueada → 429 LOGIN_BLOQUEADO no formato único de erro, sem cookie', async () => {
    await mockUser({ lockedUntil: new Date(Date.now() + 10 * 60_000) });
    const res = await http()
      .post('/api/auth/login')
      .send({ email: 'camila@ex.com', password: 'senha1234' });

    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({
      statusCode: 429,
      code: 'LOGIN_BLOQUEADO',
      details: { retryAfterSeconds: expect.any(Number) },
    });
    expect(res.body.message).toMatch(/Tente novamente em 10 minutos/);
    expect(refreshCookie(res)).toBeUndefined();
  });
});

describe('POST /api/auth/refresh', () => {
  it('sem cookie → 401 e apaga o cookie', async () => {
    const res = await http().post('/api/auth/refresh').send({});
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_INVALIDO');
    expect(refreshCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });

  it('refresh no corpo (formato da etapa 2) não é mais aceito', async () => {
    const res = await http().post('/api/auth/refresh').send({ refreshToken: 'qualquer' });
    expect(res.status).toBe(401);
    expect(db.session.findUnique).not.toHaveBeenCalled();
  });

  it('cookie válido → 200 { accessToken }, cookie novo (rotação) e o access funciona', async () => {
    db.session.findUnique.mockResolvedValue(activeSession());
    db.session.updateMany.mockResolvedValue({ count: 1 });

    const res = await http().post('/api/auth/refresh').set('Cookie', 'psiapp_refresh=token-velho');

    expect(res.status).toBe(200);
    expect(Object.keys(res.body)).toEqual(['accessToken']);
    expect(db.session.findUnique.mock.calls[0][0].where).toEqual({ tokenHash: hashToken('token-velho') });

    const cookie = refreshCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookieValue(cookie!)).not.toBe('token-velho');
    expect(cookieValue(cookie!).length).toBeGreaterThan(40);

    db.user.findFirst.mockResolvedValue({ id: 'u1', name: 'Camila', email: 'c@ex.com', role: 'PATIENT', tenantId: 't1' });
    const me = await http().get('/api/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`);
    expect(me.status).toBe(200);
  });

  it('renovação concorrente (outra aba) → 409 e o cookie NÃO é apagado', async () => {
    db.session.findUnique.mockResolvedValue(
      activeSession({ revokedAt: new Date(Date.now() - 1000), revokedReason: 'ROTATED' })
    );
    const res = await http().post('/api/auth/refresh').set('Cookie', 'psiapp_refresh=t');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('REFRESH_CONCORRENTE');
    expect(refreshCookie(res)).toBeUndefined();
  });

  it('reuso de token rotacionado → 401 REFRESH_REUTILIZADO, família revogada e cookie apagado', async () => {
    db.session.findUnique.mockResolvedValue(
      activeSession({ revokedAt: new Date(Date.now() - REUSE_GRACE_MS - 5000), revokedReason: 'ROTATED' })
    );
    db.session.updateMany.mockResolvedValue({ count: 1 });
    const res = await http().post('/api/auth/refresh').set('Cookie', 'psiapp_refresh=roubado');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('REFRESH_REUTILIZADO');
    expect(db.session.updateMany.mock.calls[0][0].data.revokedReason).toBe('REUSE_DETECTED');
    expect(refreshCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('POST /api/auth/logout', () => {
  it('revoga a sessão no servidor e apaga o cookie (204)', async () => {
    db.session.findUnique.mockResolvedValue({ familyId: 'fam-1' });
    db.session.updateMany.mockResolvedValue({ count: 1 });
    const res = await http().post('/api/auth/logout').set('Cookie', 'psiapp_refresh=meu-token');
    expect(res.status).toBe(204);
    expect(db.session.findUnique.mock.calls[0][0].where).toEqual({ tokenHash: hashToken('meu-token') });
    expect(db.session.updateMany.mock.calls[0][0].data.revokedReason).toBe('LOGOUT');
    expect(refreshCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
    expect(refreshCookie(res)).toMatch(/Path=\/api\/auth/);
  });

  it('sem cookie (ou access vencido) também responde 204', async () => {
    const res = await http().post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(db.session.updateMany).not.toHaveBeenCalled();
  });
});

describe('CORS com credenciais', () => {
  it('origem do front recebe Allow-Origin exato e Allow-Credentials', async () => {
    const res = await http()
      .options('/api/auth/refresh')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('origem desconhecida não é liberada', async () => {
    const res = await http()
      .options('/api/auth/refresh')
      .set('Origin', 'https://site-malicioso.example')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

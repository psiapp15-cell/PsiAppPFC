import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { signAccessToken } from '../src/shared/utils/jwt';

const db = prisma as unknown as PrismaMock;
const token = signAccessToken({ sid: 'fam1', sub: 'u_pat', role: 'PATIENT', tenantId: 't1' });
const http = () => request(app.getHttpServer());

describe('access token preso à sessão (etapa 5)', () => {
  it('sessão ativa: token aceito e conferido com família, usuário, tenant e papel', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u_pat', name: 'C', email: 'c@x.com', role: 'PATIENT', tenantId: 't1' });
    const res = await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    const where = db.session.findFirst.mock.calls[0][0].where;
    expect(where).toMatchObject({
      familyId: 'fam1',
      userId: 'u_pat',
      tenantId: 't1',
      revokedAt: null,
      user: { role: 'PATIENT' },
    });
    expect(where.expiresAt.gt).toBeInstanceOf(Date);
  });

  it('sessão revogada (logout, reuso, troca de senha) ou papel alterado → 401 na hora', async () => {
    db.session.findFirst.mockResolvedValue(null);
    const res = await http().get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('TOKEN_INVALIDO');
    expect(db.user.findFirst).not.toHaveBeenCalled();
  });
});

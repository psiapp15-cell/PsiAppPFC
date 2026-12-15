import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Prisma } from '@prisma/client';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { hashPassword } from '../src/shared/utils/password';
import jwt from 'jsonwebtoken';
import { signAccessToken } from '../src/shared/utils/jwt';
import { env } from '../src/config/env';

const db = prisma as unknown as PrismaMock;

const patient = signAccessToken({ sid: 'fam1', sub: 'u_pat', role: 'PATIENT', tenantId: 't1' });
const psychologist = signAccessToken({ sid: 'fam1', sub: 'u_psy', role: 'PSYCHOLOGIST', tenantId: 't1' });
const admin = signAccessToken({ sid: 'fam1', sub: 'u_adm', role: 'ADMIN', tenantId: 't1' });

const http = () => request(app.getHttpServer());

describe('RBAC: papel errado recebe 403', () => {
  it.each([
    ['paciente aceitando consulta', 'patch', '/api/appointments/a1/accept', patient],
    ['paciente recusando consulta', 'patch', '/api/appointments/a1/reject', patient],
    ['psicólogo solicitando consulta', 'post', '/api/appointments', psychologist],
    ['admin cancelando consulta', 'patch', '/api/appointments/a1/cancel', admin],
    ['paciente listando usuários', 'get', '/api/users', patient],
    ['psicólogo listando usuários', 'get', '/api/users', psychologist],
    ['paciente listando tenants', 'get', '/api/tenants', patient],
    ['paciente criando tenant', 'post', '/api/tenants', patient],
    ['paciente listando consultas de outro paciente', 'get', '/api/appointments/patient/p9', patient],
    ['psicólogo listando consultas de outro psicólogo', 'get', '/api/appointments/psychologist/p9', psychologist],
    ['psicólogo listando vínculos de outro psicólogo', 'get', '/api/therapeutic-bonds/psychologist/p9', psychologist],
    ['paciente cadastrando horário', 'post', '/api/scheduling', patient],
    ['paciente listando pacientes', 'get', '/api/patients', patient],
  ] as const)('%s', async (_label, method, path, token) => {
    const res = await http()[method](path).set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(403);
  });
});

describe('autenticação', () => {
  it('rotas de tenants exigem token', async () => {
    expect((await http().get('/api/tenants')).status).toBe(401);
    expect((await http().post('/api/tenants').send({ name: 'X', slug: 'x' })).status).toBe(401);
  });

  it('refresh JWT antigo (typ refresh, etapa 2) não serve como access token', async () => {
    const legacy = jwt.sign(
      { sub: 'u_pat', role: 'PATIENT', tenantId: 't1', typ: 'refresh' },
      env.JWT_SECRET,
      { expiresIn: '7d' }
    );
    const res = await http().get('/api/auth/me').set('Authorization', `Bearer ${legacy}`);
    expect(res.status).toBe(401);
  });

  it('cadastro público com role ADMIN → 400', async () => {
    const res = await http().post('/api/auth/register').send({
      tenantId: 't1',
      name: 'Invasor',
      email: 'invasor@ex.com',
      password: 'senha1234',
      role: 'ADMIN',
    });
    expect(res.status).toBe(400);
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('login responde 200 (não 201)', async () => {
    db.user.findMany.mockResolvedValue([
      {
        id: 'u_pat',
        name: 'Camila',
        email: 'camila@ex.com',
        role: 'PATIENT',
        tenantId: 't1',
        passwordHash: await hashPassword('senha1234'),
      },
    ]);
    const res = await http().post('/api/auth/login').send({ email: 'camila@ex.com', password: 'senha1234' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('PATIENT');
  });
});

describe('usuários', () => {
  it('não-admin só consulta o próprio cadastro', async () => {
    const res = await http().get('/api/users/u_outro').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(404);
    expect(db.user.findFirst).not.toHaveBeenCalled();
  });
});

describe('consultas via HTTP', () => {
  it('solicitação: paciente vem do token mesmo sem patientId no corpo (fluxo do front)', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.availability.findFirst.mockResolvedValue({
      id: 'av1',
      tenantId: 't1',
      psychologistId: 'psy1',
      date: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      time: '10:00',
      isBooked: false,
      psychologist: { userId: 'u_psy' },
    });
    db.availability.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.create.mockResolvedValue({
      id: 'a1',
      status: 'PENDENTE',
      patient: { user: { name: 'Camila' } },
    });

    const res = await http()
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patient}`)
      .send({ psychologistId: 'psy1', availabilityId: 'av1' });

    expect(res.status).toBe(201);
    expect(db.appointment.create.mock.calls[0][0].data.patientId).toBe('pat1');
  });

  it('violação do índice único (corrida) vira 409, não 500', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.availability.findFirst.mockResolvedValue({
      id: 'av1',
      tenantId: 't1',
      psychologistId: 'psy1',
      date: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      time: '10:00',
      isBooked: false,
      psychologist: { userId: 'u_psy' },
    });
    db.availability.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.22.0',
      })
    );

    const res = await http()
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patient}`)
      .send({ availabilityId: 'av1' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ statusCode: 409, error: expect.any(String) });
  });

  it('recusa sem corpo funciona (motivo é opcional)', async () => {
    const pending = {
      id: 'a1',
      tenantId: 't1',
      patientId: 'pat1',
      psychologistId: 'psy1',
      availabilityId: 'av1',
      status: 'PENDENTE',
      scheduledAt: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      patient: { user: { id: 'u_pat', name: 'Camila' } },
      psychologist: { user: { id: 'u_psy', name: 'Dra. Ana' } },
    };
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.appointment.findFirst.mockResolvedValue(pending);
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue({ ...pending, status: 'RECUSADA' });

    const res = await http()
      .patch('/api/appointments/a1/reject')
      .set('Authorization', `Bearer ${psychologist}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('RECUSADA');
  });
});

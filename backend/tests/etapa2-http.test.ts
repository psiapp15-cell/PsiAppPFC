import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { signAccessToken } from '../src/shared/utils/jwt';

/** Etapa 2: formato único de erro (doc 22.3) e RBAC das rotas novas. */
const db = prisma as unknown as PrismaMock;

const patient = signAccessToken({ sid: 'fam1', sub: 'u_pat', role: 'PATIENT', tenantId: 't1' });
const psychologist = signAccessToken({ sid: 'fam1', sub: 'u_psy', role: 'PSYCHOLOGIST', tenantId: 't1' });

const http = () => request(app.getHttpServer());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('formato único de erro (seção 22.3)', () => {
  it('401 sem token: statusCode, error, code, message, requestId e timestamp', async () => {
    const res = await http().get('/api/appointments/me');
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({
      statusCode: 401,
      error: 'Unauthorized',
      code: 'NAO_AUTENTICADO',
      message: 'Token de autenticação ausente ou inválido.',
    });
    expect(res.body.requestId).toMatch(UUID);
    expect(res.headers['x-request-id']).toBe(res.body.requestId);
    expect(new Date(res.body.timestamp).toString()).not.toBe('Invalid Date');
  });

  it('reaproveita o x-request-id recebido', async () => {
    const res = await http().get('/api/appointments/me').set('x-request-id', 'req-teste-123');
    expect(res.body.requestId).toBe('req-teste-123');
  });

  it('400 de validação traz code VALIDACAO e detalhes por campo', async () => {
    const res = await http().post('/api/auth/login').send({ email: 'nao-e-email' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: 'Bad Request', code: 'VALIDACAO', message: 'Erro de validação.' });
    expect(res.body.details.fieldErrors.email).toBeDefined();
  });

  it('409 de horário ocupado traz code HORARIO_INDISPONIVEL', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.availability.findFirst.mockResolvedValue({
      id: 'av1',
      tenantId: 't1',
      psychologistId: 'psy1',
      date: new Date(Date.now() + 5 * 24 * 3600 * 1000),
      time: '10:00',
      isBooked: true,
      psychologist: { userId: 'u_psy' },
    });
    db.availability.updateMany.mockResolvedValue({ count: 0 });

    const res = await http()
      .post('/api/appointments')
      .set('Authorization', `Bearer ${patient}`)
      .send({ availabilityId: 'av1' });

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      error: 'Conflict',
      code: 'HORARIO_INDISPONIVEL',
      message: 'O horário selecionado não está mais disponível.',
    });
  });

  it('rota inexistente → 404 no mesmo formato', async () => {
    const res = await http().get('/api/nao-existe').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found', code: 'NAO_ENCONTRADO' });
  });

  it('busca com filtro sensível → 400 FILTRO_NAO_PERMITIDO', async () => {
    const res = await http().get('/api/psychologists?genero=feminino').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('FILTRO_NAO_PERMITIDO');
    expect(res.body.details.rejected).toEqual(['genero']);
  });
});

describe('RBAC das rotas novas', () => {
  it.each([
    ['paciente lendo a disponibilidade de psicólogo', 'get', '/api/scheduling/me', patient],
    ['paciente editando horário', 'patch', '/api/scheduling/av1', patient],
    ['psicólogo pedindo reagendamento', 'post', '/api/appointments/a1/reschedule', psychologist],
    ['paciente registrando desfecho', 'patch', '/api/appointments/a1/complete', patient],
    ['paciente registrando falta', 'patch', '/api/appointments/a1/no-show', patient],
  ] as const)('%s → 403', async (_label, method, path, token) => {
    const res = await http()[method](path).set('Authorization', `Bearer ${token}`).send({});
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('ACESSO_NEGADO');
  });

  it('GET /scheduling/me como psicóloga responde 200', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findMany.mockResolvedValue([{ id: 'av1', isBooked: false, appointments: [] }]);
    const res = await http().get('/api/scheduling/me').set('Authorization', `Bearer ${psychologist}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('PATCH /scheduling/:id sem campos → 400', async () => {
    const res = await http()
      .patch('/api/scheduling/av1')
      .set('Authorization', `Bearer ${psychologist}`)
      .send({});
    expect(res.status).toBe(400);
  });

  it('GET /psychologists devolve envelope paginado', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([]);
    const res = await http().get('/api/psychologists?specialty=Ansiedade').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ items: [], page: 1, pageSize: 12, total: 0 });
  });

  it('PATCH /notifications/:id/read e alias GET /notifications', async () => {
    db.notification.updateMany.mockResolvedValue({ count: 1 });
    const read = await http().patch('/api/notifications/n1/read').set('Authorization', `Bearer ${patient}`);
    expect(read.status).toBe(200);

    db.notification.findMany.mockResolvedValue([]);
    const list = await http().get('/api/notifications').set('Authorization', `Bearer ${patient}`);
    expect(list.status).toBe(200);
  });
});

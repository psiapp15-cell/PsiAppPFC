import './nest-app';
import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { signAccessToken } from '../src/shared/utils/jwt';
import { exportMyData } from '../src/modules/users/service';
import { getPatientById, listPatients } from '../src/modules/patients/service';
import { searchPsychologists, getPsychologistById } from '../src/modules/psychologists/service';
import { listAvailabilityByPsychologist } from '../src/modules/scheduling/service';

const db = prisma as unknown as PrismaMock;
const http = () => request(app.getHttpServer());
const tok = (sub: string, role: string) => signAccessToken({ sid: 'fam1', sub, role, tenantId: 't1' });
const patient = tok('u_pat', 'PATIENT');
const psychologist = tok('u_psy', 'PSYCHOLOGIST');

describe('minimização de dados (LGPD)', () => {
  it('busca e perfil de psicólogo não levam o e-mail', async () => {
    db.psychologistProfile.findMany.mockResolvedValue([]);
    await searchPsychologists('t1', {});
    expect(db.psychologistProfile.findMany.mock.calls[0][0].include.user.select).toEqual({ id: true, name: true });

    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'p1', availabilities: [] });
    await getPsychologistById('t1', 'p1');
    expect(db.psychologistProfile.findFirst.mock.calls[0][0].include.user.select).toEqual({ id: true, name: true });
  });

  it('psicólogo vê só nome do paciente; administrador vê contato', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.patientProfile.findMany.mockResolvedValue([]);
    await listPatients('t1', 'u_psy', 'PSYCHOLOGIST');
    const psyView = db.patientProfile.findMany.mock.calls[0][0].select;
    expect(psyView.phone).toBeUndefined();
    expect(psyView.birthDate).toBeUndefined();
    expect(psyView.user.select.email).toBeUndefined();

    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    await getPatientById('t1', 'u_adm', 'ADMIN', 'pat1');
    const adminView = db.patientProfile.findFirst.mock.calls[0][0].select;
    expect(adminView).toMatchObject({ phone: true, birthDate: true, user: { select: { email: true } } });
  });

  it('agenda aberta de um psicólogo mostra só horários livres de hoje em diante', async () => {
    db.availability.findMany.mockResolvedValue([]);
    await listAvailabilityByPsychologist('t1', 'psy1', new Date('2026-12-15T12:00:00Z'));
    const args = db.availability.findMany.mock.calls[0][0];
    expect(args.where).toMatchObject({ tenantId: 't1', psychologistId: 'psy1', isBooked: false });
    expect(args.where.date.gte).toBeInstanceOf(Date);
    expect(args.select.appointments).toBeUndefined();
  });
});

describe('direito de acesso do titular: exportação', () => {
  function mocks() {
    db.user.findFirst.mockResolvedValue({ id: 'u_pat', patientProfile: { id: 'pat1' }, psychologistProfile: null });
    for (const m of ['appointment', 'message', 'notification', 'session', 'auditLog'] as const) {
      db[m].findMany.mockResolvedValue([]);
    }
    db.auditLog.create.mockResolvedValue({});
  }

  it('só dados do próprio usuário, sem hash de senha nem token, e auditado', async () => {
    mocks();
    const out = await exportMyData('t1', 'u_pat');
    const userSelect = db.user.findFirst.mock.calls[0][0].select;
    expect(userSelect.passwordHash).toBeUndefined();
    expect(db.user.findFirst.mock.calls[0][0].where).toEqual({ id: 'u_pat', tenantId: 't1' });
    expect(db.appointment.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', patientId: 'pat1' });
    expect(db.session.findMany.mock.calls[0][0].select.tokenHash).toBeUndefined();
    expect(db.notification.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', userId: 'u_pat' });
    expect(db.auditLog.create.mock.calls[0][0].data.action).toBe('DADOS_EXPORTADOS');
    expect(out.notes.join(' ')).toMatch(/prontuário/i);
  });

  it('HTTP: exige login e usa o usuário do token', async () => {
    expect((await http().get('/api/users/me/export')).status).toBe(401);
    mocks();
    const res = await http().get('/api/users/me/export').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(200);
    expect(db.user.findFirst.mock.calls[0][0].where.id).toBe('u_pat');
  });
});

describe('IDOR / BOLA: trocar ids na URL não dá acesso', () => {
  it('paciente consultando outro usuário → 404 sem consultar o banco', async () => {
    const res = await http().get('/api/users/u_outro').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(404);
    expect(db.user.findFirst).not.toHaveBeenCalled();
  });

  it('marcar notificação de outra pessoa como lida → 404 (filtro pelo dono)', async () => {
    db.notification.updateMany.mockResolvedValue({ count: 0 });
    const res = await http().patch('/api/notifications/n_alheia/read').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(404);
    expect(db.notification.updateMany.mock.calls[0][0].where).toMatchObject({ id: 'n_alheia', userId: 'u_pat' });
  });

  it('marcar mensagem alheia como lida → filtro pelo destinatário do token', async () => {
    db.message.updateMany.mockResolvedValue({ count: 0 });
    db.message.findFirst.mockResolvedValue(null);
    const res = await http().patch('/api/messages/m_alheia/read').set('Authorization', `Bearer ${patient}`);
    expect(res.status).toBe(404);
    const call = db.message.updateMany.mock.calls[0]?.[0] ?? db.message.findFirst.mock.calls[0]?.[0];
    expect(call.where).toMatchObject({ recipientId: 'u_pat' });
  });

  it('prontuário de paciente sem vínculo → 404, sem ler registros', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.therapeuticBond.findFirst.mockResolvedValue(null);
    const res = await http().get('/api/medical-records/patients/pat_alheio').set('Authorization', `Bearer ${psychologist}`);
    expect(res.status).toBe(404);
    expect(db.medicalRecord.findMany).not.toHaveBeenCalled();
  });

  it('tenant vem do token, nunca do header x-tenant-id', async () => {
    db.notification.findMany.mockResolvedValue([]);
    await http().get('/api/notifications').set('Authorization', `Bearer ${patient}`).set('x-tenant-id', 't_outro');
    expect(db.notification.findMany.mock.calls[0][0].where.tenantId).toBe('t1');
  });
});

describe('mass assignment', () => {
  it('cadastro recusa campos extras (ex.: failedLoginAttempts, role ADMIN)', async () => {
    const res = await http().post('/api/auth/register').send({
      name: 'Ana',
      email: 'ana@x.com',
      password: 'senha1234',
      failedLoginAttempts: 0,
    });
    expect(res.status).toBe(400);
  });

  it('troca de senha recusa campos extras', async () => {
    const res = await http()
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${patient}`)
      .send({ currentPassword: 'a', newPassword: 'novaSenha9', userId: 'u_outro' });
    expect(res.status).toBe(400);
    expect(db.user.findFirst).not.toHaveBeenCalled();
  });
});

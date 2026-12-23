import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import { app } from './nest-app';
import { signAccessToken } from '../src/shared/utils/jwt';
import { hashPassword } from '../src/shared/utils/password';
import { hashToken } from '../src/modules/auth/session';
import { pendingDocuments } from '../src/modules/account/terms';
import * as account from '../src/modules/account/service';
import * as clinic from '../src/modules/clinic/service';
import * as auth from '../src/modules/auth/service';
import { registerSchema } from '../src/modules/auth/schemas';
import { csvCell } from '../src/modules/audit/service';
import { psychologistDashboard, rate } from '../src/modules/dashboard/service';
import { sendReminders } from '../src/jobs/reminders';
import * as mailer from '../src/shared/email/mailer';

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-01T12:00:00.000Z');
const http = () => request(app.getHttpServer());
const bearer = (role: string) =>
  `Bearer ${signAccessToken({ sub: `u_${role}`, role: role as never, tenantId: 't1', sid: 'f1' })}`;

const sendMail = vi.spyOn(mailer, 'sendMail');
beforeEach(() => {
  sendMail.mockReset();
  sendMail.mockResolvedValue(true);
});

describe('recuperação de senha (RF-016)', () => {
  it('guarda só o hash, envia o token por e-mail e invalida links anteriores', async () => {
    db.user.findMany.mockResolvedValue([{ id: 'u1', tenantId: 't1', name: 'Camila' }]);
    await account.requestPasswordReset('camila@ex.com', NOW);
    const token = sendMail.mock.calls[0][0].text.match(/reset-password#(\S+)/)![1];
    const { data } = db.passwordReset.create.mock.calls[0][0];
    expect(data.tokenHash).toBe(hashToken(token));
    expect(JSON.stringify(data)).not.toContain(token);
    expect(data.expiresAt.getTime() - NOW.getTime()).toBe(30 * 60_000);
    expect(db.passwordReset.deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1', usedAt: null } });
  });

  it('a resposta HTTP é a mesma com e sem conta', async () => {
    db.user.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: 'u1', tenantId: 't1', name: 'C' }]);
    const a = await http().post('/api/auth/forgot-password').send({ email: 'nao@ex.com' });
    const b = await http().post('/api/auth/forgot-password').send({ email: 'sim@ex.com' });
    expect([a.status, b.status]).toEqual([202, 202]);
    expect(a.body).toEqual(b.body);
  });

  it.each([
    ['inexistente', null],
    ['usado', { id: 'r', usedAt: NOW, expiresAt: new Date('2026-12-02') }],
    ['vencido', { id: 'r', usedAt: null, expiresAt: NOW }],
  ])('link %s → 400 e a senha não muda', async (_nome, row) => {
    db.passwordReset.findUnique.mockResolvedValue(row);
    await expect(account.resetPassword('t'.repeat(43), 'novaSenha9', NOW)).rejects.toMatchObject({
      statusCode: 400,
      code: 'LINK_INVALIDO',
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('dois usos simultâneos: quem perde a corrida não troca a senha', async () => {
    db.passwordReset.findUnique.mockResolvedValue({ id: 'r', userId: 'u1', tenantId: 't1', usedAt: null, expiresAt: new Date('2026-12-02') });
    db.passwordReset.updateMany.mockResolvedValue({ count: 0 });
    await expect(account.resetPassword('t'.repeat(43), 'novaSenha9', NOW)).rejects.toMatchObject({ code: 'LINK_INVALIDO' });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('troca a senha, desbloqueia a conta e encerra todas as sessões', async () => {
    db.passwordReset.findUnique.mockResolvedValue({ id: 'r', userId: 'u1', tenantId: 't1', usedAt: null, expiresAt: new Date('2026-12-02') });
    db.passwordReset.updateMany.mockResolvedValue({ count: 1 });
    await account.resetPassword('t'.repeat(43), 'novaSenha9', NOW);
    expect(db.user.update.mock.calls[0][0].data).toMatchObject({ failedLoginAttempts: 0, lockedUntil: null });
    expect(db.session.updateMany.mock.calls[0][0].where).toEqual({ userId: 'u1', revokedAt: null });
  });
});

describe('minha conta (RF-009, RF-017)', () => {
  it('psicólogo grava preferências e dados profissionais', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u_PSYCHOLOGIST', consents: [] });
    const res = await http()
      .patch('/api/users/me')
      .set('Authorization', bearer('PSYCHOLOGIST'))
      .send({ ageRange: 'Adultos', careNotes: 'Sala acessível', city: 'Anápolis', state: 'go', sessionPriceCents: 15000 });
    expect(res.status).toBe(200);
    expect(db.user.update.mock.calls[0][0].data.psychologistProfile.update).toEqual({
      ageRange: 'Adultos', careNotes: 'Sala acessível', city: 'Anápolis', state: 'GO', sessionPriceCents: 15000,
    });
  });

  it.each([
    ['PATIENT', { bio: 'x' }],
    ['PSYCHOLOGIST', { phone: '62999990000' }],
    ['PATIENT', { role: 'ADMIN' }],
    ['PATIENT', { email: 'novo@ex.com' }],
    ['PSYCHOLOGIST', { crp: '09/99999' }],
  ])('%s enviando %o → 400', async (role, body) => {
    const res = await http().patch('/api/users/me').set('Authorization', bearer(role)).send(body);
    expect(res.status).toBe(400);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('a auditoria registra os campos alterados, nunca os valores', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u1', consents: [] });
    await account.updateAccount('t1', 'u1', 'PATIENT', { phone: '62999990000' });
    expect(JSON.stringify(db.auditLog.create.mock.calls)).not.toContain('62999990000');
  });
});

describe('termos (RF-021)', () => {
  const base = { name: 'Camila', email: 'c@ex.com', password: 'senha1234' };

  it.each([undefined, false, 'true'])('cadastro com acceptTerms=%s é recusado', (acceptTerms) => {
    expect(registerSchema.safeParse({ ...base, acceptTerms }).success).toBe(false);
  });

  it('versão nova volta a ficar pendente', () => {
    expect(pendingDocuments([{ document: 'TERMOS_DE_USO', version: '0.9' }, { document: 'POLITICA_DE_PRIVACIDADE', version: '1.0' }]))
      .toEqual(['TERMOS_DE_USO']);
  });

  it('cadastro grava os dois aceites com o IP', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't1' });
    await auth.register(registerSchema.parse({ ...base, acceptTerms: true }), '10.0.0.1');
    const rows = db.user.create.mock.calls[0][0].data.consents.create;
    expect(rows).toHaveLength(2);
    expect(rows.every((r: { ip: string }) => r.ip === '10.0.0.1')).toBe(true);
  });
});

describe('exclusão da conta (RF-022, RNE-021)', () => {
  const user = async () => ({ id: 'u1', tenantId: 't1', passwordHash: await hashPassword('senha1234'), lockedUntil: null });

  it('com consulta futura → 409 e nada é alterado', async () => {
    db.user.findFirst.mockResolvedValue(await user());
    db.appointment.count.mockResolvedValue(1);
    await expect(account.deleteAccount('t1', 'u1', 'PATIENT', 'senha1234', NOW)).rejects.toMatchObject({
      statusCode: 409, code: 'CONTA_COM_CONSULTAS',
    });
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('senha errada → 400 e conta como tentativa errada', async () => {
    db.user.findFirst.mockResolvedValue(await user());
    db.user.update.mockResolvedValue({ failedLoginAttempts: 1 });
    await expect(account.deleteAccount('t1', 'u1', 'PATIENT', 'errada123', NOW)).rejects.toMatchObject({ statusCode: 400 });
    expect(db.user.update.mock.calls[0][0].data).toEqual({ failedLoginAttempts: { increment: 1 } });
  });

  it.each([[0, 'Conta excluída'], [3, undefined]])(
    'com %i registro(s) clínico(s) o nome vira %s, e o prontuário nunca é apagado',
    async (records, name) => {
      db.user.findFirst.mockResolvedValue(await user());
      db.appointment.count.mockResolvedValue(0);
      db.medicalRecord.count.mockResolvedValue(records);
      await account.deleteAccount('t1', 'u1', 'PATIENT', 'senha1234', NOW);
      const { data } = db.user.update.mock.calls[0][0];
      expect(data.name).toBe(name);
      expect(data.email).toBe('excluida-u1@psiapp.invalid');
      expect(data.deletedAt).toBe(NOW);
      expect(db.patientProfile.updateMany.mock.calls[0][0].data).toEqual({ phone: null, birthDate: null });
      expect(db.medicalRecord.deleteMany).not.toHaveBeenCalled();
      expect(db.appointment.deleteMany).not.toHaveBeenCalled();
      expect(db.session.updateMany).toHaveBeenCalled();
    }
  );

  it('administração não se exclui por esta rota', async () => {
    await expect(account.deleteAccount('t1', 'u1', 'ADMIN', 'x', NOW)).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('pedido de acesso ao prontuário (RF-022)', () => {
  it('sem vínculo → 404', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.therapeuticBond.findFirst.mockResolvedValue(null);
    await expect(account.requestRecordAccess('t1', 'u1', 'psy1')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('cria o pedido, avisa o psicólogo e calcula o prazo de 15 dias', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.therapeuticBond.findFirst.mockResolvedValue({ psychologist: { userId: 'u_psy' } });
    db.recordAccessRequest.create.mockResolvedValue({ id: 'rq', createdAt: NOW, patient: { user: { name: 'Camila' } } });
    const row = await account.requestRecordAccess('t1', 'u1', 'psy1');
    expect(row.dueAt.toISOString()).toBe('2026-12-16T12:00:00.000Z');
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 'u_psy', type: 'RECORD_ACCESS_REQUEST' });
  });

  it('segundo pedido em aberto → 409', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.therapeuticBond.findFirst.mockResolvedValue({ psychologist: { userId: 'u_psy' } });
    db.recordAccessRequest.findFirst.mockResolvedValue({ id: 'rq' });
    await expect(account.requestRecordAccess('t1', 'u1', 'psy1')).rejects.toMatchObject({ statusCode: 409 });
  });

  it('só o psicólogo que recebeu pode atender', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy2' });
    db.recordAccessRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(account.answerRecordRequest('t1', 'u2', 'rq')).rejects.toMatchObject({ statusCode: 404 });
    expect(db.recordAccessRequest.updateMany.mock.calls[0][0].where).toMatchObject({ psychologistId: 'psy2', tenantId: 't1' });
  });
});

describe('clínica (RF-023)', () => {
  it.each(['PATIENT', 'PSYCHOLOGIST'])('%s não acessa a administração', async (role) => {
    for (const path of ['/api/tenants/me', '/api/tenants/me/agenda', '/api/audit', '/api/audit/export']) {
      expect((await http().get(path).set('Authorization', bearer(role))).status).toBe(403);
    }
  });

  it('convite guarda só o hash e vale sete dias', async () => {
    db.tenantInvite.create.mockResolvedValue({ id: 'i1', email: 'p@ex.com' });
    const r = await clinic.invitePsychologist('t1', 'adm', 'p@ex.com', NOW);
    const token = r.link.split('convite=')[1];
    const { data } = db.tenantInvite.create.mock.calls[0][0];
    expect(data.tokenHash).toBe(hashToken(token));
    expect(data.expiresAt.toISOString()).toBe('2026-12-08T12:00:00.000Z');
  });

  const input = registerSchema.parse({
    name: 'Rafael', email: 'p@ex.com', password: 'senha1234', role: 'PSYCHOLOGIST', crp: '09/12345',
    acceptTerms: true, inviteToken: 'c'.repeat(43), tenantId: 't_outro',
  });
  const future = new Date(Date.now() + 86_400_000);

  it('o convite define a clínica, mesmo que o corpo peça outra', async () => {
    db.tenantInvite.findUnique.mockResolvedValue({ id: 'i1', tenantId: 't_clinica', email: 'p@ex.com', expiresAt: future, acceptedAt: null });
    db.tenantInvite.updateMany.mockResolvedValue({ count: 1 });
    await auth.register(input);
    expect(db.user.create.mock.calls[0][0].data.tenantId).toBe('t_clinica');
  });

  it.each([
    ['de outro e-mail', { email: 'x@ex.com', expiresAt: future, acceptedAt: null }],
    ['vencido', { email: 'p@ex.com', expiresAt: new Date(0), acceptedAt: null }],
    ['já usado', { email: 'p@ex.com', expiresAt: future, acceptedAt: NOW }],
  ])('convite %s → 400', async (_n, row) => {
    db.tenantInvite.findUnique.mockResolvedValue({ id: 'i1', tenantId: 't_clinica', ...row });
    await expect(auth.register(input)).rejects.toMatchObject({ code: 'LINK_INVALIDO' });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  it('não desativa profissional com consulta futura', async () => {
    db.psychologistProfile.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.count.mockResolvedValue(2);
    await expect(clinic.setProfessionalActive('t1', 'adm', 'psy1', false, NOW)).rejects.toMatchObject({
      statusCode: 409, code: 'PROFISSIONAL_COM_CONSULTAS',
    });
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('a agenda consolidada não pede observações nem motivos ao banco', async () => {
    db.appointment.findMany.mockResolvedValue([]);
    await clinic.clinicAgenda('t1', { days: 7 }, NOW);
    const { select, where } = db.appointment.findMany.mock.calls[0][0];
    expect(select).not.toHaveProperty('notes');
    expect(select).not.toHaveProperty('statusReason');
    expect(where.tenantId).toBe('t1');
  });

  it('nome da clínica vira slug válido', () => {
    expect(clinic.clinicSlug('Clínica São José')).toMatch(/^clinica-sao-jose-[0-9a-f]{6}$/);
    expect(clinic.clinicSlug('!!!')).toMatch(/^clinica-[0-9a-f]{6}$/);
  });
});

describe('auditoria (RF-024)', () => {
  it('filtra por ação e período, no tenant do token', async () => {
    db.auditLog.findMany.mockResolvedValue([]);
    db.auditLog.count.mockResolvedValue(0);
    const res = await http()
      .get('/api/audit?action=LOGIN_FALHA&from=2026-12-01&to=2026-12-02&page=2')
      .set('Authorization', bearer('ADMIN'));
    expect(res.status).toBe(200);
    const q = db.auditLog.findMany.mock.calls[0][0];
    expect(q.where).toMatchObject({ tenantId: 't1', action: 'LOGIN_FALHA' });
    expect(q.where.createdAt.gte.toISOString()).toBe('2026-12-01T03:00:00.000Z');
    expect(q.skip).toBe(20);
  });

  it('CSV neutraliza fórmulas e escapa aspas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell(null)).toBe('""');
  });
});

describe('painel do psicólogo (RF-018)', () => {
  it('calcula comparecimento, cancelamento, resposta e ocupação', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.appointment.count.mockResolvedValue(1);
    db.availability.count.mockResolvedValueOnce(20).mockResolvedValueOnce(5);
    const row = (status: string, hours: number | null, late = false) => ({
      status, createdAt: NOW, respondedAt: hours === null ? null : new Date(NOW.getTime() + hours * 3_600_000), lateCancellation: late,
    });
    db.appointment.findMany.mockResolvedValue([
      row('REALIZADA', 2), row('REALIZADA', 4), row('REALIZADA', null), row('NAO_COMPARECEU', 6),
      row('CANCELADA', null, true), row('RECUSADA', null), row('EXPIRADA', null),
    ]);
    const { indicators } = await psychologistDashboard('t1', 'u1', NOW);
    expect(indicators).toEqual({
      periodDays: 30, attendanceRate: 75, cancellationRate: 20, lateCancellations: 1, averageResponseHours: 4, occupancyRate: 25,
    });
  });

  it('sem dados devolve null, não zero', () => expect(rate(0, 0)).toBeNull());
});

describe('histórico (RF-008)', () => {
  it('paciente não consegue trocar o dono pela query', async () => {
    db.appointment.findMany.mockResolvedValue([]);
    db.appointment.count.mockResolvedValue(0);
    const res = await http().get('/api/appointments/history?patientId=outro').set('Authorization', bearer('PATIENT'));
    expect(res.status).toBe(200);
    const { where, take } = db.appointment.findMany.mock.calls[0][0];
    expect(where).toMatchObject({ tenantId: 't1', patient: { userId: 'u_PATIENT' } });
    expect(where).not.toHaveProperty('patientId');
    expect(take).toBe(10);
  });

  it('status que não é de histórico → 400', async () => {
    const res = await http().get('/api/appointments/history?status=PENDENTE').set('Authorization', bearer('PATIENT'));
    expect(res.status).toBe(400);
  });
});

describe('vínculo encerrado pelo paciente (RF-020)', () => {
  it('avisa o psicólogo', async () => {
    db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
    db.therapeuticBond.findFirst.mockResolvedValue({
      id: 'b1', status: 'ACTIVE',
      patient: { userId: 'u_pat', user: { name: 'Camila' } }, psychologist: { userId: 'u_psy', user: { name: 'Ana' } },
    });
    db.appointment.count.mockResolvedValue(0);
    db.therapeuticBond.updateMany.mockResolvedValue({ count: 1 });
    const res = await http().patch('/api/therapeutic-bonds/psychologists/psy1/end').set('Authorization', bearer('PATIENT')).send({});
    expect(res.status).toBe(200);
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({ userId: 'u_psy', message: expect.stringContaining('Camila') });
  });
});

describe('lembretes (RF-025)', () => {
  const user = (id: string, emailReminders: boolean) => ({ user: { id, name: id, email: `${id}@ex.com`, emailReminders } });
  const row = { id: 'a1', tenantId: 't1', scheduledAt: new Date('2026-12-02T10:00:00.000Z'), patient: user('camila', true), psychologist: user('ana', false) };

  it('notifica os dois e só envia e-mail a quem deixou ligado, sem citar o outro', async () => {
    db.appointment.findMany.mockResolvedValue([row]);
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    expect(await sendReminders(NOW)).toBe(1);
    expect(db.notification.create).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].to).toBe('camila@ex.com');
    expect(sendMail.mock.calls[0][0].text).not.toContain('ana');
  });

  it('outra instância já enviou → não repete', async () => {
    db.appointment.findMany.mockResolvedValue([row]);
    db.appointment.updateMany.mockResolvedValue({ count: 0 });
    expect(await sendReminders(NOW)).toBe(0);
    expect(db.notification.create).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });
});

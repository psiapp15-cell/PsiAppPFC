import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import {
  listMyAvailability,
  updateAvailability,
} from '../src/modules/scheduling/service';
import { markNotificationRead } from '../src/modules/notifications/service';
import {
  listContacts,
  listMessagesForUser,
  markMessageRead,
  sendMessage,
} from '../src/modules/messages/service';
import { register } from '../src/modules/auth/service';

const db = prisma as unknown as PrismaMock;
const NOW = new Date('2026-12-01T12:00:00.000Z');

describe('GET /scheduling/me (disponibilidade do psicólogo autenticado)', () => {
  it('resolve o perfil pelo token e lista de hoje (São Paulo) em diante, com a consulta ativa', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findMany.mockResolvedValue([]);

    await listMyAvailability('t1', 'u_psy', new Date('2026-12-02T01:00:00.000Z')); // 22:00 do dia 01 em SP

    const args = db.availability.findMany.mock.calls[0][0];
    expect(args.where).toEqual({
      tenantId: 't1',
      psychologistId: 'psy1',
      date: { gte: new Date('2026-12-01T00:00:00.000Z') },
    });
    expect(args.include.appointments.where).toEqual({ status: { in: ['PENDENTE', 'CONFIRMADA'] } });
  });

  it('usuário sem perfil de psicólogo → 403', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue(null);
    await expect(listMyAvailability('t1', 'u_pat', NOW)).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('PATCH /scheduling/:id (editar horário)', () => {
  const existing = {
    id: 'av1',
    tenantId: 't1',
    psychologistId: 'psy1',
    date: new Date('2026-12-10T00:00:00.000Z'),
    time: '09:00',
    modality: 'ONLINE',
  };

  it('altera data/hora de horário livre', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce(null);
    db.appointment.findFirst.mockResolvedValue(null);
    db.availability.update.mockResolvedValue({ ...existing, time: '10:00' });

    await updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1', { time: '10:00' }, NOW);

    expect(db.availability.update).toHaveBeenCalledWith({
      where: { id: 'av1' },
      data: { date: existing.date, time: '10:00' },
    });
    // checagem de duplicidade ignora o próprio horário
    expect(db.availability.findFirst.mock.calls[1][0].where.id).toEqual({ not: 'av1' });
  });

  it('só modalidade: não revalida data nem duplicidade', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(existing);
    db.appointment.findFirst.mockResolvedValue(null);
    db.availability.update.mockResolvedValue(existing);

    await updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1', { modality: 'PRESENCIAL' }, NOW);

    expect(db.availability.findFirst).toHaveBeenCalledTimes(1);
    expect(db.availability.update.mock.calls[0][0].data.modality).toBe('PRESENCIAL');
  });

  it('horário com consulta ativa → 409 HORARIO_COM_CONSULTA', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(existing);
    db.appointment.findFirst.mockResolvedValue({ id: 'a1' });
    await expect(
      updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1', { time: '10:00' }, NOW)
    ).rejects.toMatchObject({ statusCode: 409, code: 'HORARIO_COM_CONSULTA' });
    expect(db.availability.update).not.toHaveBeenCalled();
  });

  it('nova data no passado → 422', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(existing);
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(
      updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1', { date: new Date('2026-11-20') }, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('horário de outro psicólogo → 404', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(null);
    await expect(
      updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av9', { time: '10:00' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.availability.findFirst.mock.calls[0][0].where).toMatchObject({ psychologistId: 'psy1' });
  });

  it('conflito com outro horário → 409 HORARIO_DUPLICADO', async () => {
    db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
    db.availability.findFirst.mockResolvedValueOnce(existing).mockResolvedValueOnce({ id: 'av2' });
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(
      updateAvailability('t1', 'u_psy', 'PSYCHOLOGIST', 'av1', { time: '10:00' }, NOW)
    ).rejects.toMatchObject({ statusCode: 409, code: 'HORARIO_DUPLICADO' });
  });
});

describe('notificações', () => {
  it('marca uma notificação do próprio usuário como lida', async () => {
    db.notification.updateMany.mockResolvedValue({ count: 1 });
    await expect(markNotificationRead('t1', 'u_pat', 'n1')).resolves.toEqual({ id: 'n1', read: true });
    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', tenantId: 't1', userId: 'u_pat' },
      data: { read: true },
    });
  });

  it('notificação de outro usuário → 404', async () => {
    db.notification.updateMany.mockResolvedValue({ count: 0 });
    await expect(markNotificationRead('t1', 'u_pat', 'n9')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('mensagens (etapa 2)', () => {
  it('caixa de entrada traz remetente com nome e papel, sem e-mail', async () => {
    db.message.findMany.mockResolvedValue([]);
    await listMessagesForUser('t1', 'u_psy');
    const args = db.message.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ tenantId: 't1', recipientId: 'u_psy' });
    expect(args.include.sender).toEqual({ select: { id: true, name: true, role: true } });
  });

  it('contatos do paciente: psicólogos com consulta, sem repetição', async () => {
    db.appointment.findMany.mockResolvedValue([
      { patient: { user: { id: 'u_pat', name: 'Camila' } }, psychologist: { user: { id: 'u_psy', name: 'Dra. Ana' } } },
      { patient: { user: { id: 'u_pat', name: 'Camila' } }, psychologist: { user: { id: 'u_psy', name: 'Dra. Ana' } } },
      { patient: { user: { id: 'u_pat', name: 'Camila' } }, psychologist: { user: { id: 'u_bru', name: 'Dr. Bruno' } } },
    ]);

    const contacts = await listContacts('t1', 'u_pat', 'PATIENT');

    expect(db.appointment.findMany.mock.calls[0][0].where).toEqual({ tenantId: 't1', patient: { userId: 'u_pat' } });
    // ordem alfabética ("Dr. Bruno" vem antes de "Dra. Ana")
    expect(contacts).toEqual([
      { id: 'u_bru', name: 'Dr. Bruno', role: 'PSYCHOLOGIST' },
      { id: 'u_psy', name: 'Dra. Ana', role: 'PSYCHOLOGIST' },
    ]);
  });

  it('contatos do psicólogo: pacientes com consulta', async () => {
    db.appointment.findMany.mockResolvedValue([
      { patient: { user: { id: 'u_pat', name: 'Camila' } }, psychologist: { user: { id: 'u_psy', name: 'Dra. Ana' } } },
    ]);
    const contacts = await listContacts('t1', 'u_psy', 'PSYCHOLOGIST');
    expect(contacts).toEqual([{ id: 'u_pat', name: 'Camila', role: 'PATIENT' }]);
  });

  it('admin não tem contatos (canal só entre paciente e psicólogo)', async () => {
    await expect(listContacts('t1', 'u_adm', 'ADMIN')).resolves.toEqual([]);
    expect(db.appointment.findMany).not.toHaveBeenCalled();
  });

  it('enviar mensagem notifica o destinatário (RF-013)', async () => {
    db.user.findFirst.mockResolvedValue({ id: 'u_psy' });
    db.appointment.findFirst.mockResolvedValue({ id: 'a1' });
    db.message.create.mockResolvedValue({ id: 'm1', sender: { id: 'u_pat', name: 'Camila' } });

    await sendMessage('t1', 'u_pat', { recipientId: 'u_psy', subject: 'Horário', body: 'Oi' });

    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      tenantId: 't1',
      userId: 'u_psy',
      type: 'NEW_MESSAGE',
      message: 'Camila enviou: Horário.',
    });
  });

  it('marcar como lida só vale para mensagem recebida', async () => {
    db.message.updateMany.mockResolvedValue({ count: 0 });
    await expect(markMessageRead('t1', 'u_pat', 'm1')).rejects.toMatchObject({ statusCode: 404 });
    expect(db.message.updateMany.mock.calls[0][0].where).toEqual({
      id: 'm1',
      tenantId: 't1',
      recipientId: 'u_pat',
    });
  });
});

describe('cadastro sem tenantId (front)', () => {
  it('usa o tenant público (PUBLIC_TENANT_SLUG, padrão "demo")', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't_demo' });
    db.user.findFirst.mockResolvedValue(null);
    db.user.create.mockResolvedValue({ id: 'u1' });

    await register({
      name: 'Nova Paciente',
      email: 'nova@ex.com',
      password: 'senha1234',
      role: 'PATIENT',
    });

    expect(db.tenant.findUnique).toHaveBeenCalledWith({ where: { slug: 'demo' }, select: { id: true } });
    expect(db.user.create.mock.calls[0][0].data.tenantId).toBe('t_demo');
    expect(db.user.create.mock.calls[0][0].data.patientProfile.create.tenantId).toBe('t_demo');
  });

  it('e-mail repetido → 409 EMAIL_JA_CADASTRADO', async () => {
    db.tenant.findUnique.mockResolvedValue({ id: 't_demo' });
    db.user.findFirst.mockResolvedValue({ id: 'u_existente' });
    await expect(
      register({ name: 'X Y', email: 'camila@ex.com', password: 'senha1234', role: 'PATIENT' })
    ).rejects.toMatchObject({ statusCode: 409, code: 'EMAIL_JA_CADASTRADO' });
  });
});

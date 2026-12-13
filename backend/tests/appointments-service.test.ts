import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import * as appointments from '../src/modules/appointments/service';

const db = prisma as unknown as PrismaMock;

const NOW = new Date('2026-12-01T12:00:00.000Z');

function slot(overrides: Record<string, unknown> = {}) {
  return {
    id: 'av1',
    tenantId: 't1',
    psychologistId: 'psy1',
    date: new Date('2026-12-05T00:00:00.000Z'),
    time: '10:00',
    modality: 'ONLINE',
    isBooked: false,
    psychologist: { userId: 'u_psy' },
    ...overrides,
  };
}

function appt(overrides: Record<string, unknown> = {}) {
  return {
    id: 'a1',
    tenantId: 't1',
    patientId: 'pat1',
    psychologistId: 'psy1',
    availabilityId: 'av1',
    status: 'PENDENTE',
    scheduledAt: new Date('2026-12-05T13:00:00.000Z'),
    patient: { id: 'pat1', user: { id: 'u_pat', name: 'Camila' } },
    psychologist: { id: 'psy1', specialty: 'Ansiedade', user: { id: 'u_psy', name: 'Dra. Ana' } },
    availability: null,
    ...overrides,
  };
}

function asPatient() {
  db.patientProfile.findFirst.mockResolvedValue({ id: 'pat1' });
}
function asPsychologist() {
  db.psychologistProfile.findFirst.mockResolvedValue({ id: 'psy1' });
}

describe('solicitar consulta', () => {
  it('usa o paciente do token, reserva o horário e cria PENDENTE com início real', async () => {
    asPatient();
    db.availability.findFirst.mockResolvedValue(slot());
    db.availability.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.create.mockResolvedValue(appt());

    await appointments.createRequest(
      't1',
      'u_pat',
      { availabilityId: 'av1', patientId: 'OUTRO-PACIENTE' },
      NOW
    );

    expect(db.patientProfile.findFirst).toHaveBeenCalledWith({
      where: { tenantId: 't1', userId: 'u_pat' },
      select: { id: true },
    });
    expect(db.availability.updateMany).toHaveBeenCalledWith({
      where: { id: 'av1', tenantId: 't1', isBooked: false },
      data: { isBooked: true },
    });
    const data = db.appointment.create.mock.calls[0][0].data;
    expect(data.patientId).toBe('pat1'); // nunca o do corpo
    expect(data.psychologistId).toBe('psy1');
    expect(data.status).toBe('PENDENTE');
    expect(data.scheduledAt.toISOString()).toBe('2026-12-05T13:00:00.000Z'); // 10:00 em São Paulo
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u_psy',
      type: 'APPOINTMENT_REQUEST',
    });
  });

  it('horário já reservado → 409', async () => {
    asPatient();
    db.availability.findFirst.mockResolvedValue(slot());
    db.availability.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      appointments.createRequest('t1', 'u_pat', { availabilityId: 'av1' }, NOW)
    ).rejects.toMatchObject({ statusCode: 409 });
    expect(db.appointment.create).not.toHaveBeenCalled();
  });

  it.each([
    ['passado', { date: new Date('2026-11-30T00:00:00.000Z') }],
    ['menos de 2 h de antecedência', { date: new Date('2026-12-01T00:00:00.000Z'), time: '10:30' }],
    ['além de 60 dias', { date: new Date('2027-02-15T00:00:00.000Z') }],
  ])('horário %s → 422', async (_label, overrides) => {
    asPatient();
    db.availability.findFirst.mockResolvedValue(slot(overrides));
    await expect(
      appointments.createRequest('t1', 'u_pat', { availabilityId: 'av1' }, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
    expect(db.availability.updateMany).not.toHaveBeenCalled();
  });

  it('horário inexistente ou de outro psicólogo → 404', async () => {
    asPatient();
    db.availability.findFirst.mockResolvedValue(null);
    await expect(
      appointments.createRequest('t1', 'u_pat', { availabilityId: 'zz' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });

    db.availability.findFirst.mockResolvedValue(slot());
    await expect(
      appointments.createRequest('t1', 'u_pat', { availabilityId: 'av1', psychologistId: 'psy9' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('usuário sem perfil de paciente → 403', async () => {
    db.patientProfile.findFirst.mockResolvedValue(null);
    await expect(
      appointments.createRequest('t1', 'u_x', { availabilityId: 'av1' }, NOW)
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

describe('aceitar solicitação', () => {
  it('só busca consultas do próprio psicólogo (consulta de outro → 404)', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(appointments.accept('t1', 'u_psy', 'a1', NOW)).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(db.appointment.findFirst.mock.calls[0][0].where).toEqual({
      id: 'a1',
      tenantId: 't1',
      psychologistId: 'psy1',
    });
  });

  it('confirma, registra resposta, cria o vínculo e notifica o paciente', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt());
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'CONFIRMADA' }));

    const res = await appointments.accept('t1', 'u_psy', 'a1', NOW);

    expect(res.status).toBe('CONFIRMADA');
    expect(db.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1', status: 'PENDENTE' },
      data: { status: 'CONFIRMADA', respondedAt: NOW, statusReason: null },
    });
    expect(db.therapeuticBond.upsert.mock.calls[0][0]).toMatchObject({
      create: { patientId: 'pat1', psychologistId: 'psy1', status: 'ACTIVE' },
      update: { status: 'ACTIVE', endedAt: null },
    });
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u_pat',
      type: 'APPOINTMENT_CONFIRMED',
    });
  });

  it('status diferente de PENDENTE → 422', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt({ status: 'CANCELADA' }));
    await expect(appointments.accept('t1', 'u_psy', 'a1', NOW)).rejects.toMatchObject({
      statusCode: 422,
    });
  });

  it('horário já passou → 422', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(
      appt({ scheduledAt: new Date('2026-12-01T11:00:00.000Z') })
    );
    await expect(appointments.accept('t1', 'u_psy', 'a1', NOW)).rejects.toMatchObject({
      statusCode: 422,
    });
  });

  it('alteração concorrente (update não encontra PENDENTE) → 409', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt());
    db.appointment.updateMany.mockResolvedValue({ count: 0 });
    await expect(appointments.accept('t1', 'u_psy', 'a1', NOW)).rejects.toMatchObject({
      statusCode: 409,
    });
    expect(db.therapeuticBond.upsert).not.toHaveBeenCalled();
  });
});

describe('recusar solicitação', () => {
  it('recusa com motivo e libera o horário', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt());
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'RECUSADA' }));

    await appointments.reject('t1', 'u_psy', 'a1', { reason: 'Agenda cheia' }, NOW);

    expect(db.appointment.updateMany.mock.calls[0][0].data).toEqual({
      status: 'RECUSADA',
      respondedAt: NOW,
      statusReason: 'Agenda cheia',
    });
    expect(db.availability.updateMany).toHaveBeenCalledWith({
      where: { id: 'av1', tenantId: 't1' },
      data: { isBooked: false },
    });
  });
});

describe('cancelar consulta', () => {
  it('paciente cancela PENDENTE: CANCELADA, horário liberado, psicólogo notificado', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValue(appt());
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'CANCELADA' }));

    const res = await appointments.cancel('t1', 'u_pat', 'PATIENT', 'a1', {}, NOW);

    expect(res.status).toBe('CANCELADA');
    expect(db.appointment.findFirst.mock.calls[0][0].where).toMatchObject({ patientId: 'pat1' });
    expect(db.appointment.updateMany.mock.calls[0][0].data).toMatchObject({
      status: 'CANCELADA',
      lateCancellation: false,
    });
    expect(db.availability.updateMany).toHaveBeenCalledWith({
      where: { id: 'av1', tenantId: 't1' },
      data: { isBooked: false },
    });
    expect(db.notification.create.mock.calls[0][0].data.userId).toBe('u_psy');
  });

  it('CONFIRMADA com menos de 24 h → cancelamento tardio (RNE-015)', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValue(
      appt({ status: 'CONFIRMADA', scheduledAt: new Date('2026-12-02T09:00:00.000Z') })
    );
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'CANCELADA' }));

    await appointments.cancel('t1', 'u_pat', 'PATIENT', 'a1', {}, NOW);

    expect(db.appointment.updateMany.mock.calls[0][0].data.lateCancellation).toBe(true);
  });

  it('psicólogo cancela a própria consulta e o paciente é notificado', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt({ status: 'CONFIRMADA' }));
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'CANCELADA' }));

    await appointments.cancel('t1', 'u_psy', 'PSYCHOLOGIST', 'a1', {}, NOW);

    expect(db.appointment.findFirst.mock.calls[0][0].where).toMatchObject({ psychologistId: 'psy1' });
    expect(db.notification.create.mock.calls[0][0].data.userId).toBe('u_pat');
  });

  it('consulta já realizada → 422', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValue(appt({ status: 'REALIZADA' }));
    await expect(
      appointments.cancel('t1', 'u_pat', 'PATIENT', 'a1', {}, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('consulta que já começou → 422', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValue(
      appt({ status: 'CONFIRMADA', scheduledAt: new Date('2026-12-01T11:30:00.000Z') })
    );
    await expect(
      appointments.cancel('t1', 'u_pat', 'PATIENT', 'a1', {}, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('consulta inexistente ou de outro paciente → 404', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(
      appointments.cancel('t1', 'u_pat', 'PATIENT', 'zzz', {}, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('administrador não cancela consulta → 403', async () => {
    await expect(
      appointments.cancel('t1', 'u_adm', 'ADMIN', 'a1', {}, NOW)
    ).rejects.toMatchObject({ statusCode: 403 });
  });
});

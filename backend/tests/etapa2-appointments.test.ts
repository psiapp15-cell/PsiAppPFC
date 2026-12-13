import { describe, it, expect } from 'vitest';
import { prisma } from '../src/shared/prisma/prismaClient';
import type { PrismaMock } from './helpers/prisma-mock';
import * as appointments from '../src/modules/appointments/service';

/**
 * Etapa 2: ciclo completo da consulta (doc 17.5).
 * Reagendamento (RNE-016), desfecho (RNE-018) e expiração (RNE-014).
 */
const db = prisma as unknown as PrismaMock;

const NOW = new Date('2026-12-01T12:00:00.000Z');

function slot(overrides: Record<string, unknown> = {}) {
  return {
    id: 'av2',
    tenantId: 't1',
    psychologistId: 'psy1',
    date: new Date('2026-12-08T00:00:00.000Z'),
    time: '15:00',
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
    originAppointmentId: null,
    status: 'CONFIRMADA',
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

describe('reagendamento (RNE-016)', () => {
  it('cria nova solicitação PENDENTE ligada à original, sem mexer na original', async () => {
    asPatient();
    db.appointment.findFirst
      .mockResolvedValueOnce(appt()) // original
      .mockResolvedValueOnce(null); // nenhum pedido pendente
    db.availability.findFirst.mockResolvedValue(slot());
    db.availability.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.create.mockResolvedValue(appt({ id: 'a2', status: 'PENDENTE', originAppointmentId: 'a1' }));

    const created = await appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av2' }, NOW);

    expect(created.status).toBe('PENDENTE');
    const data = db.appointment.create.mock.calls[0][0].data;
    expect(data.originAppointmentId).toBe('a1');
    expect(data.patientId).toBe('pat1');
    expect(data.scheduledAt.toISOString()).toBe('2026-12-08T18:00:00.000Z'); // 15:00 em São Paulo
    // A original continua CONFIRMADA até o aceite: nenhum updateMany em consulta.
    expect(db.appointment.updateMany).not.toHaveBeenCalled();
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      userId: 'u_psy',
      title: 'Pedido de reagendamento',
    });
  });

  it('consulta que não está CONFIRMADA → 422', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValueOnce(appt({ status: 'PENDENTE' }));
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 422, code: 'TRANSICAO_INVALIDA' });
  });

  it('consulta de outro paciente → 404', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValueOnce(null);
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a9', { availabilityId: 'av2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.appointment.findFirst.mock.calls[0][0].where).toMatchObject({ patientId: 'pat1' });
  });

  it('já existe pedido pendente para a consulta → 409', async () => {
    asPatient();
    db.appointment.findFirst
      .mockResolvedValueOnce(appt())
      .mockResolvedValueOnce({ id: 'a2' });
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 409, code: 'REAGENDAMENTO_PENDENTE' });
    expect(db.appointment.create).not.toHaveBeenCalled();
  });

  it('horário de outro psicólogo → 404', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValueOnce(appt()).mockResolvedValueOnce(null);
    db.availability.findFirst.mockResolvedValue(slot({ psychologistId: 'psy2' }));
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('mesmo horário da consulta atual → 422', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValueOnce(appt());
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av1' }, NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('novo horário já reservado → 409 HORARIO_INDISPONIVEL', async () => {
    asPatient();
    db.appointment.findFirst.mockResolvedValueOnce(appt()).mockResolvedValueOnce(null);
    db.availability.findFirst.mockResolvedValue(slot());
    db.availability.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      appointments.reschedule('t1', 'u_pat', 'a1', { availabilityId: 'av2' }, NOW)
    ).rejects.toMatchObject({ statusCode: 409, code: 'HORARIO_INDISPONIVEL' });
  });

  it('aceite do pedido marca a original como REAGENDADA e libera o horário dela', async () => {
    asPsychologist();
    db.appointment.findFirst
      .mockResolvedValueOnce(
        appt({ id: 'a2', status: 'PENDENTE', availabilityId: 'av2', originAppointmentId: 'a1' })
      )
      .mockResolvedValueOnce({ id: 'a1', availabilityId: 'av1' });
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ id: 'a2' }));

    await appointments.accept('t1', 'u_psy', 'a2', NOW);

    const updates = db.appointment.updateMany.mock.calls.map((c) => c[0]);
    expect(updates[0]).toMatchObject({ where: { id: 'a2', status: 'PENDENTE' }, data: { status: 'CONFIRMADA' } });
    expect(updates[1]).toMatchObject({ where: { id: 'a1', status: 'CONFIRMADA' }, data: { status: 'REAGENDADA' } });
    expect(db.availability.updateMany).toHaveBeenCalledWith({
      where: { id: 'av1', tenantId: 't1' },
      data: { isBooked: false },
    });
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      type: 'APPOINTMENT_RESCHEDULED',
      userId: 'u_pat',
    });
  });

  it('recusa do pedido mantém a original e avisa o paciente', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValueOnce(
      appt({ id: 'a2', status: 'PENDENTE', availabilityId: 'av2', originAppointmentId: 'a1' })
    );
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ id: 'a2', status: 'RECUSADA' }));

    await appointments.reject('t1', 'u_psy', 'a2', {}, NOW);

    expect(db.appointment.updateMany).toHaveBeenCalledTimes(1); // só o pedido
    expect(db.notification.create.mock.calls[0][0].data.message).toMatch(/original continua confirmada/);
  });

  it('cancelar a original também cancela o pedido pendente e libera os dois horários', async () => {
    asPatient();
    db.appointment.findFirst
      .mockResolvedValueOnce(appt()) // original CONFIRMADA
      .mockResolvedValueOnce({ id: 'a2', availabilityId: 'av2' }); // pedido pendente
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: 'CANCELADA' }));

    await appointments.cancel('t1', 'u_pat', 'PATIENT', 'a1', {}, NOW);

    const updates = db.appointment.updateMany.mock.calls.map((c) => c[0]);
    expect(updates[1]).toMatchObject({ where: { id: 'a2', status: 'PENDENTE' }, data: { status: 'CANCELADA' } });
    const released = db.availability.updateMany.mock.calls.map((c) => c[0].where.id);
    expect(released).toEqual(['av1', 'av2']);
  });
});

describe('desfecho (RF-019 / RNE-018)', () => {
  const started = new Date('2026-12-05T14:00:00.000Z'); // 1 h depois do início

  it.each([
    ['REALIZADA'],
    ['NAO_COMPARECEU'],
  ] as const)('CONFIRMADA → %s depois do início', async (outcome) => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt());
    db.appointment.updateMany.mockResolvedValue({ count: 1 });
    db.appointment.findUniqueOrThrow.mockResolvedValue(appt({ status: outcome }));

    const result = await appointments.registerOutcome('t1', 'u_psy', 'a1', outcome, started);

    expect(result.status).toBe(outcome);
    expect(db.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1', status: 'CONFIRMADA' },
      data: { status: outcome, statusReason: null },
    });
  });

  it('antes do início → 422', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt());
    await expect(
      appointments.registerOutcome('t1', 'u_psy', 'a1', 'REALIZADA', NOW)
    ).rejects.toMatchObject({ statusCode: 422 });
  });

  it('consulta não confirmada → 422 TRANSICAO_INVALIDA', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(appt({ status: 'PENDENTE' }));
    await expect(
      appointments.registerOutcome('t1', 'u_psy', 'a1', 'NAO_COMPARECEU', started)
    ).rejects.toMatchObject({ statusCode: 422, code: 'TRANSICAO_INVALIDA' });
  });

  it('consulta de outro psicólogo → 404', async () => {
    asPsychologist();
    db.appointment.findFirst.mockResolvedValue(null);
    await expect(
      appointments.registerOutcome('t1', 'u_psy', 'a1', 'REALIZADA', started)
    ).rejects.toMatchObject({ statusCode: 404 });
    expect(db.appointment.findFirst.mock.calls[0][0].where).toMatchObject({ psychologistId: 'psy1' });
  });
});

describe('expiração automática (RNE-014)', () => {
  it('PENDENTE com início atingido vira EXPIRADA, libera o horário e avisa o paciente', async () => {
    db.appointment.findMany.mockResolvedValue([
      appt({ status: 'PENDENTE', scheduledAt: new Date('2026-12-01T11:00:00.000Z') }),
    ]);
    db.appointment.updateMany.mockResolvedValue({ count: 1 });

    const count = await appointments.expireOverdue(NOW);

    expect(count).toBe(1);
    expect(db.appointment.findMany.mock.calls[0][0].where).toEqual({
      status: 'PENDENTE',
      scheduledAt: { lte: NOW },
    });
    expect(db.appointment.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', tenantId: 't1', status: 'PENDENTE' },
      data: { status: 'EXPIRADA', statusReason: 'Sem resposta até o horário de início.' },
    });
    expect(db.availability.updateMany.mock.calls[0][0].data).toEqual({ isBooked: false });
    expect(db.notification.create.mock.calls[0][0].data).toMatchObject({
      type: 'APPOINTMENT_EXPIRED',
      userId: 'u_pat',
    });
  });

  it('consulta alterada no meio do caminho não é contada nem notificada', async () => {
    db.appointment.findMany.mockResolvedValue([appt({ status: 'PENDENTE' })]);
    db.appointment.updateMany.mockResolvedValue({ count: 0 });

    await expect(appointments.expireOverdue(NOW)).resolves.toBe(0);
    expect(db.notification.create).not.toHaveBeenCalled();
  });

  it('pedido de reagendamento expirado avisa que a original continua confirmada', async () => {
    db.appointment.findMany.mockResolvedValue([
      appt({ id: 'a2', status: 'PENDENTE', originAppointmentId: 'a1' }),
    ]);
    db.appointment.updateMany.mockResolvedValue({ count: 1 });

    await appointments.expireOverdue(NOW);

    expect(db.notification.create.mock.calls[0][0].data.message).toMatch(/original continua confirmada/);
  });
});

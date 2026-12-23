import type { AppointmentStatus, Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import {
  requirePatientProfileId,
  requirePsychologistProfileId,
} from '../../shared/auth/profiles';
import { bookingWindowViolation, isLateCancellation, slotStart } from '../../shared/utils/datetime';
import { createNotification } from '../notifications/service';
import {
  HISTORY_STATUSES,
  type CreateAppointmentInput,
  type HistoryQuery,
  type RescheduleInput,
  type StatusReasonInput,
} from './schemas';

/**
 * Ciclo de vida da consulta (doc 17.5).
 *
 * - O horário (`Availability`) fica reservado (`isBooked = true`) enquanto existe
 *   consulta PENDENTE ou CONFIRMADA e volta a ficar livre na recusa, no
 *   cancelamento, na expiração e quando a consulta é substituída por reagendamento.
 *   Depois do desfecho (REALIZADA/NAO_COMPARECEU) o horário, já passado, segue ocupado.
 * - A reserva usa UPDATE condicional (`isBooked = false`) dentro de transação; o
 *   índice único parcial no banco é a segunda barreira contra concorrência (RNE-003).
 * - Paciente e psicólogo sempre vêm do usuário autenticado, nunca do corpo.
 * - Transição de status inválida responde 422; conflito de horário responde 409;
 *   consulta de outro usuário responde 404 (não revela que existe).
 *
 * Transições (doc 17.5):
 *   –          → PENDENTE        paciente (solicitação ou reagendamento)
 *   PENDENTE   → CONFIRMADA      psicólogo (aceite)
 *   PENDENTE   → RECUSADA        psicólogo (recusa)
 *   PENDENTE   → CANCELADA       paciente ou psicólogo, antes do início
 *   PENDENTE   → EXPIRADA        sistema, no horário de início sem resposta (RNE-014)
 *   CONFIRMADA → CANCELADA       paciente ou psicólogo, antes do início (tardio < 24 h)
 *   CONFIRMADA → REAGENDADA      sistema, quando o pedido de reagendamento é aceito (RNE-016)
 *   CONFIRMADA → REALIZADA       psicólogo, após o início (RNE-018)
 *   CONFIRMADA → NAO_COMPARECEU  psicólogo, após o início (RNE-018)
 */

const ACTIVE_STATUSES: AppointmentStatus[] = ['PENDENTE', 'CONFIRMADA'];

/** Dados que o front precisa para montar a lista de consultas (sem dado clínico). */
export const appointmentInclude = {
  psychologist: {
    select: { id: true, specialty: true, user: { select: { id: true, name: true } } },
  },
  patient: { select: { id: true, user: { select: { id: true, name: true } } } },
  availability: { select: { id: true, date: true, time: true, modality: true } },
} satisfies Prisma.AppointmentInclude;

function formatStart(date: Date): string {
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function invalidTransition(message: string): AppError {
  return new AppError(422, message, { code: ErrorCodes.TRANSICAO_INVALIDA });
}

function concurrentChange(): AppError {
  return new AppError(409, 'A consulta foi alterada por outra operação. Atualize a página.', {
    code: ErrorCodes.ALTERACAO_CONCORRENTE,
  });
}

/* ------------------------------------------------------------------ */
/* Listagens                                                           */
/* ------------------------------------------------------------------ */

export function listByPsychologist(tenantId: string, psychologistId: string) {
  return prisma.appointment.findMany({
    where: { tenantId, psychologistId },
    include: appointmentInclude,
    orderBy: { scheduledAt: 'desc' },
  });
}

export function listByPatient(tenantId: string, patientId: string) {
  return prisma.appointment.findMany({
    where: { tenantId, patientId },
    include: appointmentInclude,
    orderBy: { scheduledAt: 'desc' },
  });
}

export async function listForUser(tenantId: string, userId: string, role: string) {
  if (role === 'ADMIN') {
    return prisma.appointment.findMany({
      where: { tenantId },
      include: appointmentInclude,
      orderBy: { scheduledAt: 'desc' },
    });
  }
  if (role === 'PSYCHOLOGIST') {
    const profile = await prisma.psychologistProfile.findFirst({
      where: { userId, tenantId },
      select: { id: true },
    });
    return profile ? listByPsychologist(tenantId, profile.id) : [];
  }
  const profile = await prisma.patientProfile.findFirst({
    where: { userId, tenantId },
    select: { id: true },
  });
  return profile ? listByPatient(tenantId, profile.id) : [];
}

/** Histórico paginado (RF-008): consultas encerradas do próprio usuário. */
export async function listHistory(tenantId: string, userId: string, role: string, q: HistoryQuery) {
  const isPatient = role === 'PATIENT';
  const where: Prisma.AppointmentWhereInput = {
    tenantId,
    ...(isPatient ? { patient: { userId } } : { psychologist: { userId } }),
    // Só o psicólogo filtra por paciente; o dono continua vindo do token.
    ...(!isPatient && q.patientId ? { patientId: q.patientId } : {}),
    status: q.status ?? { in: [...HISTORY_STATUSES] },
    ...(q.from || q.to
      ? {
          scheduledAt: {
            ...(q.from ? { gte: new Date(`${q.from}T00:00:00-03:00`) } : {}),
            ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999-03:00`) } : {}),
          },
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.appointment.findMany({
      where,
      include: appointmentInclude,
      orderBy: { scheduledAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.appointment.count({ where }),
  ]);
  return { items, page: q.page, pageSize: q.pageSize, total };
}

/* ------------------------------------------------------------------ */
/* Solicitação e reagendamento (paciente)                              */
/* ------------------------------------------------------------------ */

/**
 * Valida e reserva o horário e cria a consulta PENDENTE (RNE-003, RNE-004, RNE-013).
 * Usada pela solicitação normal e pelo reagendamento.
 */
async function bookSlot(
  tx: Prisma.TransactionClient,
  params: {
    tenantId: string;
    patientId: string;
    availabilityId: string;
    expectedPsychologistId?: string;
    notes?: string;
    originAppointmentId?: string;
    now: Date;
  }
) {
  const { tenantId, now } = params;
  const availability = await tx.availability.findFirst({
    where: { id: params.availabilityId, tenantId },
    include: { psychologist: { select: { userId: true, active: true } } },
  });
  // `active === false`: profissional desativado pela clínica (RF-023) não recebe pedidos.
  if (!availability || availability.psychologist?.active === false) {
    throw new AppError(404, 'Horário não encontrado.');
  }
  if (params.expectedPsychologistId && params.expectedPsychologistId !== availability.psychologistId) {
    throw new AppError(404, 'Horário não encontrado.');
  }

  // RNE-004 e RNE-013: horário publicado, futuro, com 2 h de antecedência e até 60 dias.
  const startsAt = slotStart(availability.date, availability.time);
  const violation = bookingWindowViolation(startsAt, now);
  if (violation) throw new AppError(422, violation, { code: ErrorCodes.FORA_DA_JANELA });

  // Reserva atômica: só um pedido concorrente consegue virar isBooked de false para true.
  const reserved = await tx.availability.updateMany({
    where: { id: availability.id, tenantId, isBooked: false },
    data: { isBooked: true },
  });
  if (reserved.count === 0) {
    throw new AppError(409, 'O horário selecionado não está mais disponível.', {
      code: ErrorCodes.HORARIO_INDISPONIVEL,
    });
  }

  const appointment = await tx.appointment.create({
    data: {
      tenantId,
      patientId: params.patientId,
      psychologistId: availability.psychologistId,
      availabilityId: availability.id,
      scheduledAt: startsAt,
      notes: params.notes,
      status: 'PENDENTE',
      originAppointmentId: params.originAppointmentId,
    },
    include: appointmentInclude,
  });

  return { appointment, psychologistUserId: availability.psychologist.userId, startsAt };
}

export async function createRequest(
  tenantId: string,
  userId: string,
  input: CreateAppointmentInput,
  now: Date = new Date()
) {
  const patientId = await requirePatientProfileId(tenantId, userId);

  return prisma.$transaction(async (tx) => {
    const { appointment, psychologistUserId, startsAt } = await bookSlot(tx, {
      tenantId,
      patientId,
      availabilityId: input.availabilityId,
      expectedPsychologistId: input.psychologistId,
      notes: input.notes,
      now,
    });

    await createNotification(tx, {
      tenantId,
      userId: psychologistUserId,
      type: 'APPOINTMENT_REQUEST',
      title: 'Nova solicitação de consulta',
      message: `${appointment.patient.user.name} solicitou ${formatStart(startsAt)}.`,
    });

    return appointment;
  });
}

/**
 * RNE-016: reagendar uma consulta CONFIRMADA cria uma nova solicitação PENDENTE
 * vinculada à original. A original continua CONFIRMADA até o aceite do pedido;
 * se ele for recusado ou expirar, nada muda na original.
 */
export async function reschedule(
  tenantId: string,
  userId: string,
  id: string,
  input: RescheduleInput,
  now: Date = new Date()
) {
  const patientId = await requirePatientProfileId(tenantId, userId);

  return prisma.$transaction(async (tx) => {
    const original = await tx.appointment.findFirst({
      where: { id, tenantId, patientId },
      include: appointmentInclude,
    });
    if (!original) throw new AppError(404, 'Agendamento não encontrado.');
    if (original.status !== 'CONFIRMADA') {
      throw invalidTransition('Somente consultas confirmadas podem ser reagendadas.');
    }
    if (original.scheduledAt.getTime() <= now.getTime()) {
      throw invalidTransition('Consultas que já começaram não podem ser reagendadas.');
    }
    if (input.availabilityId === original.availabilityId) {
      throw new AppError(422, 'Escolha um horário diferente do atual.', {
        code: ErrorCodes.TRANSICAO_INVALIDA,
      });
    }

    const pending = await tx.appointment.findFirst({
      where: { tenantId, originAppointmentId: id, status: 'PENDENTE' },
      select: { id: true },
    });
    if (pending) {
      throw new AppError(409, 'Já existe um pedido de reagendamento pendente para esta consulta.', {
        code: ErrorCodes.REAGENDAMENTO_PENDENTE,
      });
    }

    const { appointment, psychologistUserId, startsAt } = await bookSlot(tx, {
      tenantId,
      patientId,
      availabilityId: input.availabilityId,
      // Reagendamento é com o mesmo profissional; horário de outro psicólogo → 404.
      expectedPsychologistId: original.psychologistId,
      notes: input.reason,
      originAppointmentId: original.id,
      now,
    });

    await createNotification(tx, {
      tenantId,
      userId: psychologistUserId,
      type: 'APPOINTMENT_REQUEST',
      title: 'Pedido de reagendamento',
      message: `${appointment.patient.user.name} pediu para trocar a consulta de ${formatStart(original.scheduledAt)} para ${formatStart(startsAt)}.`,
    });

    return appointment;
  });
}

/* ------------------------------------------------------------------ */
/* Aceite e recusa (psicólogo responsável)                             */
/* ------------------------------------------------------------------ */

export async function accept(tenantId: string, userId: string, id: string, now: Date = new Date()) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);

  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { id, tenantId, psychologistId },
      include: appointmentInclude,
    });
    if (!appointment) throw new AppError(404, 'Agendamento não encontrado.');
    if (appointment.status !== 'PENDENTE') {
      throw invalidTransition('Somente solicitações pendentes podem ser aceitas.');
    }
    if (appointment.scheduledAt.getTime() <= now.getTime()) {
      throw invalidTransition('O horário desta solicitação já passou; ela não pode mais ser aceita.');
    }

    // Update condicional: se outra requisição mudou o status no meio do caminho, aborta.
    const changed = await tx.appointment.updateMany({
      where: { id, tenantId, status: 'PENDENTE' },
      data: { status: 'CONFIRMADA', respondedAt: now, statusReason: null },
    });
    if (changed.count === 0) throw concurrentChange();

    // RNE-019: o primeiro aceite cria o vínculo; aceite com vínculo encerrado o reativa.
    await tx.therapeuticBond.upsert({
      where: {
        tenantId_patientId_psychologistId: {
          tenantId,
          patientId: appointment.patientId,
          psychologistId,
        },
      },
      create: {
        tenantId,
        patientId: appointment.patientId,
        psychologistId,
        status: 'ACTIVE',
        startedAt: now,
      },
      update: { status: 'ACTIVE', endedAt: null },
    });

    // RNE-016: aceite de reagendamento encerra a consulta original e libera o horário dela.
    let replaced = false;
    if (appointment.originAppointmentId) {
      const original = await tx.appointment.findFirst({
        where: { id: appointment.originAppointmentId, tenantId },
        select: { id: true, availabilityId: true },
      });
      if (original) {
        const moved = await tx.appointment.updateMany({
          where: { id: original.id, tenantId, status: 'CONFIRMADA' },
          data: {
            status: 'REAGENDADA',
            statusReason: `Reagendada para ${formatStart(appointment.scheduledAt)}.`,
          },
        });
        if (moved.count > 0) {
          replaced = true;
          await releaseSlot(tx, tenantId, original.availabilityId);
        }
      }
    }

    await createNotification(tx, {
      tenantId,
      userId: appointment.patient.user.id,
      type: replaced ? 'APPOINTMENT_RESCHEDULED' : 'APPOINTMENT_CONFIRMED',
      title: replaced ? 'Reagendamento confirmado' : 'Consulta confirmada',
      message: replaced
        ? `${appointment.psychologist.user.name} confirmou a nova data da sua consulta: ${formatStart(appointment.scheduledAt)}.`
        : `${appointment.psychologist.user.name} confirmou sua consulta de ${formatStart(appointment.scheduledAt)}.`,
    });

    return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  });
}

export async function reject(
  tenantId: string,
  userId: string,
  id: string,
  input: StatusReasonInput = {},
  now: Date = new Date()
) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);

  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { id, tenantId, psychologistId },
      include: appointmentInclude,
    });
    if (!appointment) throw new AppError(404, 'Agendamento não encontrado.');
    if (appointment.status !== 'PENDENTE') {
      throw invalidTransition('Somente solicitações pendentes podem ser recusadas.');
    }

    const changed = await tx.appointment.updateMany({
      where: { id, tenantId, status: 'PENDENTE' },
      data: { status: 'RECUSADA', respondedAt: now, statusReason: input.reason ?? null },
    });
    if (changed.count === 0) throw concurrentChange();

    await releaseSlot(tx, tenantId, appointment.availabilityId);

    const isReschedule = Boolean(appointment.originAppointmentId);
    await createNotification(tx, {
      tenantId,
      userId: appointment.patient.user.id,
      type: 'APPOINTMENT_REJECTED',
      title: isReschedule ? 'Reagendamento recusado' : 'Solicitação recusada',
      message: isReschedule
        ? `${appointment.psychologist.user.name} não pôde aceitar a nova data (${formatStart(appointment.scheduledAt)}). Sua consulta original continua confirmada.`
        : `${appointment.psychologist.user.name} não pôde aceitar a consulta de ${formatStart(appointment.scheduledAt)}. Escolha outro horário.`,
    });

    return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  });
}

/* ------------------------------------------------------------------ */
/* Cancelamento (paciente ou psicólogo da consulta)                    */
/* ------------------------------------------------------------------ */

export async function cancel(
  tenantId: string,
  userId: string,
  role: string,
  id: string,
  input: StatusReasonInput = {},
  now: Date = new Date()
) {
  let ownership: Prisma.AppointmentWhereInput;
  if (role === 'PATIENT') {
    ownership = { patientId: await requirePatientProfileId(tenantId, userId) };
  } else if (role === 'PSYCHOLOGIST') {
    ownership = { psychologistId: await requirePsychologistProfileId(tenantId, userId) };
  } else {
    throw new AppError(403, 'Somente o paciente ou o psicólogo da consulta podem cancelá-la.');
  }

  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { id, tenantId, ...ownership },
      include: appointmentInclude,
    });
    if (!appointment) throw new AppError(404, 'Agendamento não encontrado.');
    if (!ACTIVE_STATUSES.includes(appointment.status)) {
      throw invalidTransition('Esta consulta não pode ser cancelada.');
    }
    if (appointment.scheduledAt.getTime() <= now.getTime()) {
      throw invalidTransition('Consultas que já começaram não podem ser canceladas.');
    }

    // RNE-015: cancelamento de consulta confirmada com menos de 24 h é tardio (permitido e sinalizado).
    const late =
      appointment.status === 'CONFIRMADA' && isLateCancellation(appointment.scheduledAt, now);

    const changed = await tx.appointment.updateMany({
      where: { id, tenantId, status: { in: ACTIVE_STATUSES } },
      data: { status: 'CANCELADA', statusReason: input.reason ?? null, lateCancellation: late },
    });
    if (changed.count === 0) throw concurrentChange();

    await releaseSlot(tx, tenantId, appointment.availabilityId);

    // Cancelar a consulta original também cancela o pedido de reagendamento pendente dela.
    const pendingReschedule = await tx.appointment.findFirst({
      where: { tenantId, originAppointmentId: id, status: 'PENDENTE' },
      select: { id: true, availabilityId: true },
    });
    if (pendingReschedule && pendingReschedule.id !== id) {
      const dropped = await tx.appointment.updateMany({
        where: { id: pendingReschedule.id, tenantId, status: 'PENDENTE' },
        data: { status: 'CANCELADA', statusReason: 'Consulta original cancelada.' },
      });
      if (dropped.count > 0) await releaseSlot(tx, tenantId, pendingReschedule.availabilityId);
    }

    const cancelledByPatient = role === 'PATIENT';
    await createNotification(tx, {
      tenantId,
      userId: cancelledByPatient ? appointment.psychologist.user.id : appointment.patient.user.id,
      type: 'APPOINTMENT_CANCELLED',
      title: late ? 'Consulta cancelada (cancelamento tardio)' : 'Consulta cancelada',
      message: `${cancelledByPatient ? appointment.patient.user.name : appointment.psychologist.user.name} cancelou a consulta de ${formatStart(appointment.scheduledAt)}.`,
    });

    return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  });
}

/* ------------------------------------------------------------------ */
/* Desfecho (psicólogo responsável, RF-019 / RNE-018)                  */
/* ------------------------------------------------------------------ */

export type Outcome = 'REALIZADA' | 'NAO_COMPARECEU';

export async function registerOutcome(
  tenantId: string,
  userId: string,
  id: string,
  outcome: Outcome,
  now: Date = new Date()
) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);

  return prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.findFirst({
      where: { id, tenantId, psychologistId },
      include: appointmentInclude,
    });
    if (!appointment) throw new AppError(404, 'Agendamento não encontrado.');
    if (appointment.status !== 'CONFIRMADA') {
      throw invalidTransition('Somente consultas confirmadas podem ter desfecho registrado.');
    }
    if (appointment.scheduledAt.getTime() > now.getTime()) {
      throw invalidTransition('O desfecho só pode ser registrado depois do horário de início.');
    }

    const changed = await tx.appointment.updateMany({
      where: { id, tenantId, status: 'CONFIRMADA' },
      data: { status: outcome, statusReason: null },
    });
    if (changed.count === 0) throw concurrentChange();

    return tx.appointment.findUniqueOrThrow({ where: { id }, include: appointmentInclude });
  });
}

/* ------------------------------------------------------------------ */
/* Expiração (sistema, RNE-014)                                        */
/* ------------------------------------------------------------------ */

/**
 * Solicitações PENDENTE cujo início já chegou viram EXPIRADA, o horário é
 * liberado e o paciente é avisado. Roda a cada 5 minutos (ver jobs/expiration.ts).
 * Retorna quantas consultas expiraram.
 */
export async function expireOverdue(now: Date = new Date()): Promise<number> {
  const overdue = await prisma.appointment.findMany({
    where: { status: 'PENDENTE', scheduledAt: { lte: now } },
    include: appointmentInclude,
    take: 200,
  });

  let expired = 0;
  for (const appointment of overdue) {
    const done = await prisma.$transaction(async (tx) => {
      const changed = await tx.appointment.updateMany({
        where: { id: appointment.id, tenantId: appointment.tenantId, status: 'PENDENTE' },
        data: { status: 'EXPIRADA', statusReason: 'Sem resposta até o horário de início.' },
      });
      if (changed.count === 0) return false;

      await releaseSlot(tx, appointment.tenantId, appointment.availabilityId);

      const isReschedule = Boolean(appointment.originAppointmentId);
      await createNotification(tx, {
        tenantId: appointment.tenantId,
        userId: appointment.patient.user.id,
        type: 'APPOINTMENT_EXPIRED',
        title: isReschedule ? 'Pedido de reagendamento expirado' : 'Solicitação expirada',
        message: isReschedule
          ? `O pedido para ${formatStart(appointment.scheduledAt)} não foi respondido a tempo. Sua consulta original continua confirmada.`
          : `${appointment.psychologist.user.name} não respondeu a solicitação de ${formatStart(appointment.scheduledAt)}. Escolha outro horário.`,
      });
      return true;
    });
    if (done) expired += 1;
  }
  return expired;
}

async function releaseSlot(tx: Prisma.TransactionClient, tenantId: string, availabilityId: string | null) {
  if (!availabilityId) return;
  await tx.availability.updateMany({
    where: { id: availabilityId, tenantId },
    data: { isBooked: false },
  });
}

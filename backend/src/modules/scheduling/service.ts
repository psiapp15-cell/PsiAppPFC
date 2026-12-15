import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { slotStart, todayLocal } from '../../shared/utils/datetime';
import type { CreateAvailabilityInput, UpdateAvailabilityInput } from './schemas';

const ACTIVE = ['PENDENTE', 'CONFIRMADA'] as const;

/**
 * Horários livres de hoje em diante de um psicólogo (rota aberta a qualquer
 * usuário do tenant). Antes devolvia também os ocupados e os passados, o que
 * expunha a agenda de atendimentos. O próprio psicólogo usa GET /scheduling/me.
 */
export function listAvailabilityByPsychologist(tenantId: string, psychologistId: string, now: Date = new Date()) {
  return prisma.availability.findMany({
    where: { tenantId, psychologistId, isBooked: false, date: { gte: todayLocal(now) } },
    select: { id: true, psychologistId: true, date: true, time: true, modality: true },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
  });
}

/**
 * Horários do psicólogo autenticado de hoje em diante (GET /scheduling/me).
 * O front conhece o id do usuário, não o do perfil; por isso a rota resolve
 * o perfil pelo token. Cada horário traz a consulta ativa (se houver), para a
 * tela mostrar quem reservou e bloquear edição/remoção.
 */
export async function listMyAvailability(tenantId: string, userId: string, now: Date = new Date()) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  return prisma.availability.findMany({
    where: { tenantId, psychologistId, date: { gte: todayLocal(now) } },
    orderBy: [{ date: 'asc' }, { time: 'asc' }],
    include: {
      appointments: {
        where: { status: { in: [...ACTIVE] } },
        select: { id: true, status: true, patient: { select: { user: { select: { name: true } } } } },
        take: 1,
      },
    },
  });
}

/** Psicólogo dono do horário: o próprio (PSYCHOLOGIST) ou o indicado pelo administrador. */
async function resolveOwner(
  tenantId: string,
  userId: string,
  role: string,
  requestedPsychologistId?: string
): Promise<string> {
  if (role === 'PSYCHOLOGIST') {
    const own = await requirePsychologistProfileId(tenantId, userId);
    if (requestedPsychologistId && requestedPsychologistId !== own) {
      throw new AppError(403, 'Você só pode gerenciar a sua própria disponibilidade.');
    }
    return own;
  }
  if (!requestedPsychologistId) {
    throw new AppError(400, 'Informe o psicólogo (psychologistId).');
  }
  const profile = await prisma.psychologistProfile.findFirst({
    where: { id: requestedPsychologistId, tenantId },
    select: { id: true },
  });
  if (!profile) throw new AppError(404, 'Psicólogo não encontrado.');
  return profile.id;
}

function assertFuture(date: Date, time: string, now: Date) {
  // RNE-013: nada de horário retroativo.
  if (slotStart(date, time).getTime() <= now.getTime()) {
    throw new AppError(422, 'Não é possível cadastrar horário no passado.', {
      code: ErrorCodes.FORA_DA_JANELA,
    });
  }
}

async function assertNotDuplicate(
  tenantId: string,
  psychologistId: string,
  date: Date,
  time: string,
  ignoreId?: string
) {
  const duplicate = await prisma.availability.findFirst({
    where: {
      tenantId,
      psychologistId,
      date,
      time,
      ...(ignoreId ? { id: { not: ignoreId } } : {}),
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new AppError(409, 'Já existe um horário cadastrado nessa data e hora.', {
      code: ErrorCodes.HORARIO_DUPLICADO,
    });
  }
}

async function assertNoActiveAppointment(tenantId: string, availabilityId: string, action: string) {
  // RNE-005 (versão simplificada): horário com consulta ativa não é alterado nem removido.
  // A versão completa (listar consultas afetadas) vem com a disponibilidade semanal.
  const active = await prisma.appointment.findFirst({
    where: { tenantId, availabilityId, status: { in: [...ACTIVE] } },
    select: { id: true },
  });
  if (active) {
    throw new AppError(
      409,
      `Este horário tem consulta pendente ou confirmada. Recuse ou cancele a consulta antes de ${action}.`,
      { code: ErrorCodes.HORARIO_COM_CONSULTA }
    );
  }
}

/** Horário do tenant que o usuário pode gerenciar (psicólogo: só os próprios). */
async function findManagedSlot(tenantId: string, userId: string, role: string, id: string) {
  const ownership =
    role === 'PSYCHOLOGIST'
      ? { psychologistId: await requirePsychologistProfileId(tenantId, userId) }
      : {};
  const slot = await prisma.availability.findFirst({
    where: { id, tenantId, ...ownership },
  });
  if (!slot) throw new AppError(404, 'Horário não encontrado.');
  return slot;
}

export async function createAvailability(
  tenantId: string,
  userId: string,
  role: string,
  input: CreateAvailabilityInput,
  now: Date = new Date()
) {
  const psychologistId = await resolveOwner(tenantId, userId, role, input.psychologistId);
  assertFuture(input.date, input.time, now);
  await assertNotDuplicate(tenantId, psychologistId, input.date, input.time);

  return prisma.availability.create({
    data: {
      tenantId,
      psychologistId,
      date: input.date,
      time: input.time,
      modality: input.modality,
    },
  });
}

export async function updateAvailability(
  tenantId: string,
  userId: string,
  role: string,
  id: string,
  input: UpdateAvailabilityInput,
  now: Date = new Date()
) {
  const slot = await findManagedSlot(tenantId, userId, role, id);
  await assertNoActiveAppointment(tenantId, id, 'alterá-lo');

  const date = input.date ?? slot.date;
  const time = input.time ?? slot.time;
  if (input.date !== undefined || input.time !== undefined) {
    assertFuture(date, time, now);
    await assertNotDuplicate(tenantId, slot.psychologistId, date, time, id);
  }

  return prisma.availability.update({
    where: { id },
    data: { date, time, ...(input.modality ? { modality: input.modality } : {}) },
  });
}

export async function removeAvailability(tenantId: string, userId: string, role: string, id: string) {
  await findManagedSlot(tenantId, userId, role, id);
  await assertNoActiveAppointment(tenantId, id, 'removê-lo');

  // Horários com histórico (consultas recusadas, canceladas...) mantêm o vínculo
  // pela FK com ON DELETE SET NULL: a consulta continua no histórico, sem o horário.
  await prisma.availability.delete({ where: { id } });
  return { id };
}

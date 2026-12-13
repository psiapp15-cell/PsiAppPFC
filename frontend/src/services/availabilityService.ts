import type { Modality, PsychologistSlot } from '../types';
import { psychologistSlotsSeed } from '../mocks/data';
import { ApiError, delay } from './http';
import { USE_MOCKS } from '../config/runtime';
import { apiRequest } from './apiClient';
import { weekdayOf } from '../utils/datetime';
import { toApiModality } from './mappers/common';
import { mapApiAvailability, type ApiAvailability } from './mappers/availabilityMapper';

/**
 * Disponibilidade do psicólogo autenticado (RF-004).
 * Modo API: GET /scheduling/me, POST /scheduling, PATCH /scheduling/:id e
 * DELETE /scheduling/:id. O dono do horário sempre vem do token.
 */

let nextId = 100;

// Modo demonstração: cópia do seed para não mutar o mock importado.
const db: PsychologistSlot[] = psychologistSlotsSeed.map((s) => ({ ...s }));

export interface SlotInput {
  date: string; // 'YYYY-MM-DD'
  time: string; // 'HH:mm'
  modality: Modality;
}

function toApiBody(input: SlotInput) {
  return { date: input.date, time: input.time, modality: toApiModality(input.modality) };
}

function isDuplicate(input: SlotInput, ignoreId?: string): boolean {
  return db.some((s) => s.id !== ignoreId && s.date === input.date && s.time === input.time);
}

function ordered(): PsychologistSlot[] {
  return [...db].sort((a, b) =>
    a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
  );
}

export async function listSlots(): Promise<PsychologistSlot[]> {
  if (!USE_MOCKS) {
    const rows = await apiRequest<ApiAvailability[]>('/scheduling/me');
    return rows.map(mapApiAvailability);
  }
  return delay(ordered().map((s) => ({ ...s })));
}

export async function addSlot(input: SlotInput): Promise<PsychologistSlot> {
  if (!input.date || !input.time) {
    return delay(null as never).then(() => {
      throw new ApiError('Informe data e horário.');
    });
  }
  if (!USE_MOCKS) {
    const created = await apiRequest<ApiAvailability>('/scheduling', {
      method: 'POST',
      body: toApiBody(input),
    });
    return mapApiAvailability(created);
  }
  if (isDuplicate(input)) {
    return delay(null as never).then(() => {
      throw new ApiError('Já existe um horário cadastrado nessa data e hora.');
    });
  }
  const slot: PsychologistSlot = {
    id: `av${(nextId += 1)}`,
    date: input.date,
    weekday: weekdayOf(input.date),
    time: input.time,
    modality: input.modality,
  };
  db.push(slot);
  return delay({ ...slot });
}

export async function updateSlot(id: string, input: SlotInput): Promise<PsychologistSlot> {
  if (!USE_MOCKS) {
    const updated = await apiRequest<ApiAvailability>(`/scheduling/${id}`, {
      method: 'PATCH',
      body: toApiBody(input),
    });
    return mapApiAvailability(updated);
  }
  const slot = db.find((s) => s.id === id);
  if (!slot) {
    return delay(null as never).then(() => {
      throw new ApiError('Horário não encontrado.');
    });
  }
  if (isDuplicate(input, id)) {
    return delay(null as never).then(() => {
      throw new ApiError('Já existe um horário cadastrado nessa data e hora.');
    });
  }
  slot.date = input.date;
  slot.weekday = weekdayOf(input.date);
  slot.time = input.time;
  slot.modality = input.modality;
  return delay({ ...slot });
}

export async function removeSlot(id: string): Promise<void> {
  if (!USE_MOCKS) {
    await apiRequest<{ id: string }>(`/scheduling/${id}`, { method: 'DELETE' });
    return;
  }
  const i = db.findIndex((s) => s.id === id);
  if (i === -1) {
    return delay(null as never).then(() => {
      throw new ApiError('Horário não encontrado.');
    });
  }
  db.splice(i, 1);
  return delay(undefined);
}

import type { PsychologistSlot } from '../../types';
import { slotDay, weekdayOf } from '../../utils/datetime';
import { mapModality } from './common';

/** Horário como devolvido por GET /scheduling/me (com a consulta ativa, se houver). */
export interface ApiAvailability {
  id: string;
  date: string;
  time: string;
  modality: string;
  isBooked: boolean;
  appointments?: Array<{
    id: string;
    status: 'PENDENTE' | 'CONFIRMADA';
    patient?: { user?: { name?: string } };
  }>;
}

export function mapApiAvailability(s: ApiAvailability): PsychologistSlot {
  const date = slotDay(s.date);
  const active = s.appointments?.[0];
  return {
    id: s.id,
    date,
    weekday: weekdayOf(date),
    time: s.time,
    modality: mapModality(s.modality),
    booked: s.isBooked || Boolean(active),
    bookedBy: active?.patient?.user?.name,
    bookedStatus: active?.status,
  };
}

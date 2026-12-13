import type { AvailableSlot, Modality, Psychologist } from '../../types';
import { slotDay, weekdayOf } from '../../utils/datetime';
import { mapModality } from './common';

interface ApiSlot {
  id: string;
  date: string;
  time: string;
  modality: string;
  isBooked?: boolean;
}

/** Perfil devolvido por GET /psychologists (itens) e GET /psychologists/:id. */
export interface ApiPsychologistProfile {
  id: string;
  tenantId: string;
  userId: string;
  crp: string;
  specialty: string | null;
  approach: string | null;
  bio: string | null;
  user: { id: string; name: string; email: string };
  availabilities?: ApiSlot[];
  nextSlot?: ApiSlot | null;
}

/** Envelope paginado de GET /psychologists (etapa 2, RF-006). */
export interface ApiPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

function inferModalityFromSlots(slots: ApiSlot[] | undefined): Modality {
  if (!slots?.length) return 'online';
  const kinds = new Set(slots.map((s) => mapModality(s.modality)));
  if (kinds.size > 1) return 'hibrido';
  return kinds.values().next().value ?? 'online';
}

function mapSlots(slots: ApiSlot[] | undefined): AvailableSlot[] {
  if (!slots?.length) return [];
  return slots
    .filter((s) => !s.isBooked)
    .map((s) => {
      // A data do horário é meia-noite UTC do dia local: o dia da semana sai
      // da parte UTC (antes usava o fuso do navegador e mostrava o dia anterior).
      const date = slotDay(s.date);
      return { id: s.id, weekday: weekdayOf(date), date, time: s.time };
    });
}

/**
 * API → modelo das telas.
 *
 * Valor da sessão, avaliação e localização ainda não existem no backend
 * (perfil profissional completo, etapa 3). Em vez de inventar números, o mapper
 * usa 0 / texto neutro e as telas mostram "Valor a combinar" e "Novo na plataforma".
 */
export function mapApiPsychologist(profile: ApiPsychologistProfile): Psychologist {
  return {
    id: profile.id,
    name: profile.user.name,
    crp: profile.crp,
    approach: profile.approach ?? 'Abordagem não informada',
    specialty: profile.specialty ?? 'Psicologia clínica',
    rating: 0,
    reviews: 0,
    modality: inferModalityFromSlots(profile.availabilities),
    location: 'Local a confirmar',
    priceMin: 0,
    priceMax: 0,
    description: profile.bio ?? profile.approach ?? 'Perfil profissional.',
    availableSlots: mapSlots(profile.availabilities),
    avatar: '',
  };
}

export function mapApiPsychologists(list: ApiPsychologistProfile[]): Psychologist[] {
  return list.map(mapApiPsychologist);
}

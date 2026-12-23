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
  sessionPriceCents?: number | null;
  city?: string | null;
  state?: string | null;
  ageRange?: string | null;
  careNotes?: string | null;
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
 * Valor e localização são opcionais no perfil; sem eles as telas mostram
 * "Valor a combinar" e "Local a confirmar". Avaliação não existe no backend: o
 * mapper usa 0 e as telas mostram "Novo na plataforma".
 */
export function mapApiPsychologist(profile: ApiPsychologistProfile): Psychologist {
  const price = (profile.sessionPriceCents ?? 0) / 100;
  return {
    id: profile.id,
    name: profile.user.name,
    crp: profile.crp,
    approach: profile.approach ?? 'Abordagem não informada',
    specialty: profile.specialty ?? 'Psicologia clínica',
    rating: 0,
    reviews: 0,
    modality: inferModalityFromSlots(profile.availabilities),
    location: [profile.city, profile.state].filter(Boolean).join(' - ') || 'Local a confirmar',
    priceMin: price,
    priceMax: price,
    description: profile.bio ?? profile.approach ?? 'Perfil profissional.',
    availableSlots: mapSlots(profile.availabilities),
    avatar: '',
    ageRange: profile.ageRange ?? undefined,
    careNotes: profile.careNotes ?? undefined,
  };
}

export function mapApiPsychologists(list: ApiPsychologistProfile[]): Psychologist[] {
  return list.map(mapApiPsychologist);
}

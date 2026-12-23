import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { horizonLocal, isBookable, slotStart, todayLocal } from '../../shared/utils/datetime';
import {
  ALLOWED_SEARCH_PARAMS,
  searchPsychologistsSchema,
  type SearchPsychologistsInput,
} from './schemas';

/** Horários livres de hoje até o horizonte de agendamento (RNE-013). */
function freeSlotsWhere(now: Date) {
  return {
    isBooked: false,
    date: { gte: todayLocal(now), lte: horizonLocal(now) },
  };
}

// Minimização (LGPD): a busca e o perfil são vistos por qualquer paciente do
// tenant; o e-mail do psicólogo não vai junto (antes ia, sem uso no front).
const profileInclude = (now: Date) =>
  ({
    user: { select: { id: true, name: true } },
    availabilities: {
      where: freeSlotsWhere(now),
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
    },
  }) satisfies Prisma.PsychologistProfileInclude;

type SlotRow = { id: string; date: Date; time: string; modality: string };

function periodOf(time: string): 'manha' | 'tarde' | 'noite' | null {
  const hour = Number(time.slice(0, 2));
  if (hour >= 6 && hour < 12) return 'manha';
  if (hour >= 12 && hour < 18) return 'tarde';
  if (hour >= 18) return 'noite';
  return null;
}

function slotMatches(slot: SlotRow, f: SearchPsychologistsInput): boolean {
  if (f.modality && slot.modality.toUpperCase() !== f.modality) return false;
  // Availability.date é meia-noite UTC do dia local: o dia da semana sai em UTC.
  if (f.weekday !== undefined && slot.date.getUTCDay() !== f.weekday) return false;
  if (f.date && slot.date.toISOString().slice(0, 10) !== f.date) return false;
  if (f.period && periodOf(slot.time) !== f.period) return false;
  return true;
}

function usesSlotFilter(f: SearchPsychologistsInput): boolean {
  return Boolean(f.modality || f.weekday !== undefined || f.date || f.period);
}

/** Recusa parâmetros fora da lista de permissões antes de qualquer outra validação (RF-010). */
export function parseSearchQuery(query: Record<string, unknown>): SearchPsychologistsInput {
  const unknown = Object.keys(query).filter(
    (k) => !(ALLOWED_SEARCH_PARAMS as readonly string[]).includes(k)
  );
  if (unknown.length > 0) {
    throw new AppError(400, `Filtro não permitido: ${unknown.join(', ')}.`, {
      code: ErrorCodes.FILTRO_NAO_PERMITIDO,
      details: { allowed: ALLOWED_SEARCH_PARAMS, rejected: unknown },
    });
  }
  const parsed = searchPsychologistsSchema.safeParse(query);
  if (!parsed.success) {
    throw new AppError(400, 'Filtro com valor inválido.', {
      code: ErrorCodes.VALIDACAO,
      details: parsed.error.flatten(),
    });
  }
  return parsed.data;
}

/**
 * Busca com filtros no servidor (RF-006), paginada (`{ items, page, pageSize, total }`).
 *
 * Especialidade e abordagem filtram no banco. Modalidade, dia da semana, data e
 * período dependem dos horários livres e são aplicados sobre eles: um psicólogo
 * aparece quando tem ao menos um horário que atende a todos esses filtros.
 * Ordenação padrão: próximo horário livre (quem não tem horário vai para o fim).
 * Cidade, UF e valor máximo filtram no banco. Profissional desativado não aparece.
 */
export async function searchPsychologists(
  tenantId: string,
  query: Record<string, unknown>,
  now: Date = new Date()
) {
  const f = parseSearchQuery(query);

  const profiles = await prisma.psychologistProfile.findMany({
    where: {
      tenantId,
      active: true,
      ...(f.city ? { city: { equals: f.city, mode: 'insensitive' as const } } : {}),
      ...(f.state ? { state: f.state } : {}),
      ...(f.maxPrice !== undefined ? { sessionPriceCents: { lte: Math.round(f.maxPrice * 100) } } : {}),
      ...(f.specialty ? { specialty: { equals: f.specialty, mode: 'insensitive' as const } } : {}),
      ...(f.approach ? { approach: { contains: f.approach, mode: 'insensitive' as const } } : {}),
    },
    include: profileInclude(now),
  });

  const rows = profiles
    .map((p) => {
      const bookable = p.availabilities.filter((s) => isBookable(s, now));
      const matching = usesSlotFilter(f) ? bookable.filter((s) => slotMatches(s, f)) : bookable;
      return { profile: p, bookable, matching };
    })
    .filter((r) => !usesSlotFilter(f) || r.matching.length > 0);

  const startOf = (r: (typeof rows)[number]) =>
    r.matching[0] ? slotStart(r.matching[0].date, r.matching[0].time).getTime() : Infinity;

  rows.sort((a, b) => {
    if (f.sort === 'valor') {
      const diff = (a.profile.sessionPriceCents ?? Infinity) - (b.profile.sessionPriceCents ?? Infinity);
      if (diff !== 0 && !Number.isNaN(diff)) return diff;
    }
    if (f.sort === 'proxima') {
      const diff = startOf(a) - startOf(b);
      if (diff !== 0 && !Number.isNaN(diff)) return diff;
    }
    return a.profile.user.name.localeCompare(b.profile.user.name, 'pt-BR');
  });

  const total = rows.length;
  const items = rows
    .slice((f.page - 1) * f.pageSize, f.page * f.pageSize)
    .map(({ profile, bookable, matching }) => ({
      ...profile,
      availabilities: bookable,
      nextSlot: matching[0] ?? null,
    }));

  return { items, page: f.page, pageSize: f.pageSize, total };
}

/** Mantida para uso interno (admin/seed); a rota pública usa `searchPsychologists`. */
export function listPsychologists(tenantId: string) {
  return prisma.psychologistProfile.findMany({
    where: { tenantId },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
}

export async function getPsychologistById(tenantId: string, id: string, now: Date = new Date()) {
  const profile = await prisma.psychologistProfile.findFirst({
    where: { id, tenantId, active: true },
    // UC-05: só horários livres que ainda podem ser solicitados (2 h a 60 dias, RNE-013).
    include: profileInclude(now),
  });
  if (!profile) throw new AppError(404, 'Psicólogo não encontrado.');
  return { ...profile, availabilities: profile.availabilities.filter((s) => isBookable(s, now)) };
}

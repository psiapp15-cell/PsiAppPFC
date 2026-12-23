import { maxPriceCap, psychologists } from '../mocks/data';
import type { Psychologist, PsychologistFilters } from '../types';
import { ApiError, delay } from './http';
import { USE_MOCKS } from '../config/runtime';
import { apiRequest } from './apiClient';
import {
  mapApiPsychologist,
  mapApiPsychologists,
  type ApiPage,
  type ApiPsychologistProfile,
} from './mappers/psychologistMapper';

/** Tamanho de página da busca (doc RF-006: 12 resultados). */
export const SEARCH_PAGE_SIZE = 12;

export interface PsychologistPage {
  items: Psychologist[];
  page: number;
  pageSize: number;
  total: number;
}

/**
 * Filtros que a API aceita (RF-010: lista fechada no backend; parâmetro fora
 * dela responde 400). `maxPrice` 0 ou acima do teto significa "qualquer valor".
 */
export function toApiSearchQuery(filters: PsychologistFilters, page = 1, pageSize = SEARCH_PAGE_SIZE) {
  return {
    specialty: filters.specialty || undefined,
    modality: filters.modality !== 'all' ? filters.modality : undefined,
    weekday: filters.weekday || undefined,
    city: filters.city?.trim() || undefined,
    state: filters.state || undefined,
    maxPrice: filters.maxPrice > 0 && filters.maxPrice < maxPriceCap ? filters.maxPrice : undefined,
    page,
    pageSize,
  };
}

/** Filtro local do modo demonstração (mesmos critérios permitidos). */
function applyFilters(list: Psychologist[], f: PsychologistFilters): Psychologist[] {
  return list.filter((p) => {
    if (f.specialty && p.specialty !== f.specialty) return false;
    if (f.modality !== 'all' && p.modality !== f.modality) return false;
    if (f.location && p.location !== f.location) return false;
    if (f.maxPrice && p.priceMin > f.maxPrice) return false;
    if (f.weekday && !p.availableSlots.some((s) => s.weekday === f.weekday)) return false;
    return true;
  });
}

/** Busca paginada (RF-006). Em modo API os filtros são aplicados no servidor. */
export async function searchPsychologists(
  filters: PsychologistFilters,
  page = 1
): Promise<PsychologistPage> {
  if (!USE_MOCKS) {
    const res = await apiRequest<ApiPage<ApiPsychologistProfile>>('/psychologists', {
      query: toApiSearchQuery(filters, page),
    });
    return { ...res, items: mapApiPsychologists(res.items) };
  }
  const all = applyFilters(psychologists, filters);
  const start = (page - 1) * SEARCH_PAGE_SIZE;
  return delay({
    items: all.slice(start, start + SEARCH_PAGE_SIZE),
    page,
    pageSize: SEARCH_PAGE_SIZE,
    total: all.length,
  });
}

/** Lista simples (primeira página). Mantida para quem só precisa dos itens. */
export async function listPsychologists(filters: PsychologistFilters): Promise<Psychologist[]> {
  return (await searchPsychologists(filters, 1)).items;
}

export async function getPsychologistById(id: string): Promise<Psychologist> {
  if (!USE_MOCKS) {
    const row = await apiRequest<ApiPsychologistProfile>(`/psychologists/${id}`);
    return mapApiPsychologist(row);
  }
  const found = psychologists.find((p) => p.id === id);
  if (!found) {
    return delay(null as never).then(() => {
      throw new ApiError('Psicólogo não encontrado.', { status: 404 });
    });
  }
  return delay(found);
}

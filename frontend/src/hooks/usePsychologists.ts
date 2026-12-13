import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  getPsychologistById,
  listPsychologists,
  searchPsychologists,
} from '../services/psychologistService';
import type { PsychologistFilters } from '../types';

export function usePsychologists(filters: PsychologistFilters) {
  return useQuery({
    queryKey: ['psychologists', filters],
    queryFn: () => listPsychologists(filters),
  });
}

/** Busca paginada (RF-006): filtros no servidor em modo API. */
export function usePsychologistSearch(filters: PsychologistFilters, page: number) {
  return useQuery({
    queryKey: ['psychologists', 'search', filters, page],
    queryFn: () => searchPsychologists(filters, page),
    placeholderData: keepPreviousData,
  });
}

export function usePsychologist(id: string | undefined) {
  return useQuery({
    queryKey: ['psychologist', id],
    queryFn: () => getPsychologistById(id as string),
    enabled: Boolean(id),
  });
}

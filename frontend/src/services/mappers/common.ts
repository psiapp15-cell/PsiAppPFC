import type { Modality } from '../../types';

/** "ONLINE" | "PRESENCIAL" | "HIBRIDO" (API) → modalidade do front. */
export function mapModality(raw?: string | null): Modality {
  const v = (raw ?? 'ONLINE').toUpperCase();
  if (v === 'PRESENCIAL') return 'presencial';
  if (v === 'HIBRIDO' || v === 'HÍBRIDO') return 'hibrido';
  return 'online';
}

/** Modalidade do front → valor aceito pela API. */
export function toApiModality(m: Modality): 'ONLINE' | 'PRESENCIAL' | 'HIBRIDO' {
  if (m === 'presencial') return 'PRESENCIAL';
  if (m === 'hibrido') return 'HIBRIDO';
  return 'ONLINE';
}

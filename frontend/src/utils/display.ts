import type { AppointmentStatus, Modality } from '../types';

export const modalityLabel: Record<Modality, string> = {
  online: 'On-line',
  presencial: 'Presencial',
  hibrido: 'Híbrido',
};

/**
 * Rótulo e cor de cada status (doc 16.4: pendente amarelo, confirmada verde,
 * recusada vermelho, expirada laranja, cancelada cinza, reagendada violeta,
 * realizada azul, não compareceu vermelho escuro). A cor nunca é o único
 * indicador: o rótulo sempre aparece junto.
 */
export const statusMeta: Record<AppointmentStatus, { label: string; color: string; bar: string }> = {
  PENDENTE: { label: 'Pendente', color: 'yellow', bar: '#E2B33C' },
  CONFIRMADA: { label: 'Confirmada', color: 'psiGreen', bar: '#5F8F66' },
  RECUSADA: { label: 'Recusada', color: 'red', bar: '#D9694C' },
  CANCELADA: { label: 'Cancelada', color: 'gray', bar: '#9b9b9b' },
  REALIZADA: { label: 'Realizada', color: 'psiTeal', bar: '#388286' },
  EXPIRADA: { label: 'Expirada', color: 'orange', bar: '#E8833A' },
  REAGENDADA: { label: 'Reagendada', color: 'violet', bar: '#7950F2' },
  NAO_COMPARECEU: { label: 'Não compareceu', color: 'red.9', bar: '#A5281B' },
};

const reais = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ','));

/** Faixa de valor; 0 significa "não informado". */
export function priceRangeLabel(min: number, max: number): string {
  if (!max) return 'Valor a combinar';
  if (min === max) return `R$ ${reais(min)}`;
  return `R$ ${reais(min)} – ${reais(max)}`;
}

export function shortDate(iso: string): string {
  const [, m, d] = iso.split('-');
  return `${d}/${m}`;
}

/** Primeira letra do nome, para avatares sem foto (dados da API). */
export function initialOf(name: string | undefined): string {
  return (name ?? '?').replace(/^(Dra?\.?\s+)/i, '').charAt(0).toUpperCase();
}

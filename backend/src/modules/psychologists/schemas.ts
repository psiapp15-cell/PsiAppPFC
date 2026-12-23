import { z } from 'zod';

/**
 * RF-006 / RF-010 / RNE-009: lista FECHADA de filtros da busca.
 * Qualquer outro parâmetro (ex.: gênero, idade, religião) é recusado com 400.
 * Ampliar esta lista exige revisão: o teste `psychologists-search.test.ts`
 * compara a lista exata e falha se alguém acrescentar um filtro sem atualizá-lo.
 */
export const ALLOWED_SEARCH_PARAMS = [
  'specialty',
  'approach',
  'modality',
  'weekday',
  'date',
  'period',
  'city',
  'state',
  'maxPrice',
  'sort',
  'page',
  'pageSize',
] as const;

export const DEFAULT_PAGE_SIZE = 12;

/** Remove acentos e padroniza para comparação ("Sáb" → "sab", "Manhã" → "manha"). */
export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase();
}

const WEEKDAYS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'] as const;

export const searchPsychologistsSchema = z
  .object({
    specialty: z.string().trim().min(1).max(80).optional(),
    approach: z.string().trim().min(1).max(120).optional(),
    modality: z
      .string()
      .transform((v) => normalize(v).toUpperCase())
      .pipe(z.enum(['ONLINE', 'PRESENCIAL', 'HIBRIDO']))
      .optional(),
    // Dia da semana: dom, seg, ter, qua, qui, sex, sab (aceita "Sáb", "SEG"...).
    weekday: z
      .string()
      .transform((v) => normalize(v).slice(0, 3))
      .pipe(z.enum(WEEKDAYS))
      .transform((v) => WEEKDAYS.indexOf(v))
      .optional(),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD')
      .optional(),
    period: z
      .string()
      .transform((v) => normalize(v))
      .pipe(z.enum(['manha', 'tarde', 'noite']))
      .optional(),
    city: z.string().trim().min(1).max(80).optional(),
    state: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
    // Em reais. Quem não informou valor fica de fora quando o filtro é usado.
    maxPrice: z.coerce.number().min(0).max(10_000).optional(),
    sort: z.enum(['proxima', 'nome', 'valor']).default('proxima'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(DEFAULT_PAGE_SIZE),
  })
  .strict();

export type SearchPsychologistsInput = z.infer<typeof searchPsychologistsSchema>;

import { z } from 'zod';

export const createAppointmentSchema = z.object({
  availabilityId: z.string().min(1),
  // Opcional e apenas conferido: o psicólogo real vem do horário escolhido.
  psychologistId: z.string().min(1).optional(),
  // Ignorado de propósito: o paciente é sempre o usuário autenticado.
  // Mantido no schema para não quebrar clientes antigos que ainda o enviam.
  patientId: z.string().optional(),
  notes: z.string().max(500).optional(),
});

/** Corpo opcional de recusa e cancelamento (motivo opcional, RF-007/RF-012). */
export const statusReasonSchema = z
  .object({
    reason: z.string().trim().max(500).optional(),
  })
  .default({});

/** Reagendamento (RF-007, RNE-016): novo horário do mesmo psicólogo. */
export const rescheduleSchema = z.object({
  availabilityId: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type StatusReasonInput = z.infer<typeof statusReasonSchema>;
export type RescheduleInput = z.infer<typeof rescheduleSchema>;

/** Situações que encerram a consulta: é o que aparece no histórico (RF-008). */
export const HISTORY_STATUSES = [
  'REALIZADA',
  'NAO_COMPARECEU',
  'CANCELADA',
  'RECUSADA',
  'REAGENDADA',
  'EXPIRADA',
] as const;

export const historyQuerySchema = z
  .object({
    status: z.enum(HISTORY_STATUSES).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD').optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD').optional(),
    patientId: z.string().max(60).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(50).default(10),
  })
  .strict();
export type HistoryQuery = z.infer<typeof historyQuerySchema>;

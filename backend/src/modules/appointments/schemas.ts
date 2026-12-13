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

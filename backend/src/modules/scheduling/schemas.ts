import { z } from 'zod';

const timeSchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato esperado HH:mm (00:00 a 23:59)');
const modalitySchema = z.enum(['ONLINE', 'PRESENCIAL', 'HIBRIDO']);

export const createAvailabilitySchema = z.object({
  // Psicólogo: ignorado (vem do token; se enviado, precisa ser o próprio).
  // Administrador: obrigatório, indica o psicólogo do tenant.
  psychologistId: z.string().min(1).optional(),
  date: z.coerce.date(),
  time: timeSchema,
  modality: modalitySchema.default('ONLINE'),
});

/** Edição de horário (doc: PATCH /availability/:id). Ao menos um campo. */
export const updateAvailabilitySchema = z
  .object({
    date: z.coerce.date().optional(),
    time: timeSchema.optional(),
    modality: modalitySchema.optional(),
  })
  .strict()
  .refine((v) => v.date !== undefined || v.time !== undefined || v.modality !== undefined, {
    message: 'Informe ao menos um campo para alterar (date, time ou modality).',
  });

export type CreateAvailabilityInput = z.infer<typeof createAvailabilitySchema>;
export type UpdateAvailabilityInput = z.infer<typeof updateAvailabilitySchema>;

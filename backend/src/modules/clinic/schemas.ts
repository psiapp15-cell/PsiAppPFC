import { z } from 'zod';
import { passwordSchema } from '../auth/schemas';

const email = z.string().trim().toLowerCase().email('E-mail inválido');

export const registerClinicSchema = z
  .object({
    clinicName: z.string().trim().min(2, 'Nome muito curto').max(120),
    name: z.string().trim().min(2, 'Nome muito curto').max(120),
    email,
    password: passwordSchema,
    acceptTerms: z.literal(true, {
      errorMap: () => ({ message: 'É preciso aceitar os termos de uso e a política de privacidade' }),
    }),
  })
  .strict();
export const inviteSchema = z.object({ email }).strict();
export const professionalStatusSchema = z.object({ active: z.boolean() }).strict();
export const agendaQuerySchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    days: z.coerce.number().int().min(1).max(60).default(14),
  })
  .strict();

export type RegisterClinicInput = z.infer<typeof registerClinicSchema>;
export type AgendaQuery = z.infer<typeof agendaQuerySchema>;

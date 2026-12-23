import { z } from 'zod';
import { passwordSchema } from '../auth/schemas';

const email = z.string().trim().toLowerCase().email('E-mail inválido');

export const forgotPasswordSchema = z.object({ email }).strict();
export const resetPasswordSchema = z
  .object({ token: z.string().min(20).max(200), newPassword: passwordSchema })
  .strict();

// null limpa o campo; ausente mantém o valor atual.
const text = (max: number) => z.string().trim().max(max).nullable().optional();

export const updateAccountSchema = z
  .object({
    name: z.string().trim().min(2, 'Nome muito curto').max(120).optional(),
    emailReminders: z.boolean().optional(),
    // Paciente
    phone: z
      .string()
      .trim()
      .regex(/^[\d\s()+-]{8,20}$/, 'Telefone inválido')
      .nullable()
      .optional(),
    // Psicólogo. O CRP não muda por aqui: identifica o profissional nos prontuários.
    specialty: text(80),
    approach: text(120),
    bio: text(1000),
    sessionPriceCents: z.number().int().min(0).max(1_000_000).nullable().optional(),
    city: text(80),
    state: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{2}$/, 'Use a sigla do estado')
      .nullable()
      .optional(),
    ageRange: text(60),
    careNotes: text(500),
  })
  .strict();

export const deleteAccountSchema = z.object({ password: z.string().min(1, 'Informe a senha').max(72) }).strict();
export const recordRequestSchema = z.object({ psychologistId: z.string().min(1).max(60) }).strict();

export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;

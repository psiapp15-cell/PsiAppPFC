import { z } from 'zod';

/** CRP no formato região/número, com ou sem o prefixo "CRP" (ex.: "CRP 06/123456"). */
export const CRP_REGEX = /^(CRP\s*)?\d{2}\/\d{4,6}$/i;

const MIN_AGE_YEARS = 18;

function isAdult(birthDate: Date, now = new Date()): boolean {
  const limit = new Date(now);
  limit.setFullYear(limit.getFullYear() - MIN_AGE_YEARS);
  return birthDate <= limit;
}

// RF-001: mínimo de 8 caracteres com letras e números.
// Máximo de 72: o bcrypt ignora o que passa de 72 bytes, e senhas enormes
// custariam CPU à toa (DoS).
const passwordSchema = z
  .string()
  .min(8, 'A senha deve ter ao menos 8 caracteres')
  .max(72, 'A senha pode ter no máximo 72 caracteres')
  .regex(/[A-Za-z]/, 'A senha deve conter letras')
  .regex(/\d/, 'A senha deve conter números');

export const registerSchema = z
  .object({
    // Opcional: sem ele, o cadastro usa o tenant público (PUBLIC_TENANT_SLUG).
    tenantId: z.string().min(1).optional(),
    name: z.string().trim().min(2, 'Nome muito curto').max(120),
    email: z.string().trim().toLowerCase().email('E-mail inválido'),
    password: passwordSchema,
    // Cadastro público só cria paciente ou psicólogo. ADMIN não pode ser
    // autoatribuído (antes era possível: escalada de privilégio).
    role: z.enum(['PATIENT', 'PSYCHOLOGIST']).default('PATIENT'),
    // Paciente
    phone: z.string().trim().max(20).optional(),
    birthDate: z.coerce
      .date()
      .refine((d) => isAdult(d), 'É necessário ter ao menos 18 anos')
      .optional(),
    // Psicólogo
    crp: z.string().trim().regex(CRP_REGEX, 'CRP inválido (use região/número, ex.: 06/123456)').optional(),
    specialty: z.string().trim().max(80).optional(),
    approach: z.string().trim().max(120).optional(),
    bio: z.string().trim().max(1000).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.role === 'PSYCHOLOGIST' && !data.crp) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['crp'],
        message: 'CRP é obrigatório para psicólogos',
      });
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido'),
  password: z.string().min(1, 'Senha obrigatória').max(72, 'Senha inválida'),
  // Opcional: desambigua quando o mesmo e-mail existe em mais de um tenant.
  tenantId: z.string().min(1).optional(),
});

/** Troca de senha (usuário autenticado). */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Informe a senha atual').max(72),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((v) => v.currentPassword !== v.newPassword, {
    path: ['newPassword'],
    message: 'A nova senha precisa ser diferente da atual',
  });

export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

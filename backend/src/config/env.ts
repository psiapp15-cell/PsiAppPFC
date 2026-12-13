import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_JWT_SECRET = 'troque-este-segredo-em-producao';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3333),
    DATABASE_URL: z.string().optional(),
    JWT_SECRET: z.string().min(1).default(DEFAULT_JWT_SECRET),
    // Segredo próprio do refresh token. Se ausente, usa JWT_SECRET; o claim `typ`
    // continua impedindo que um tipo de token seja aceito no lugar do outro.
    JWT_REFRESH_SECRET: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().min(1).optional()
    ),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
    // Fator de custo do bcrypt (doc RNF-003: 12; mínimo aceito em produção: 10).
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    CORS_ORIGIN: z.string().default('*'),
    // Tenant usado no cadastro público quando o front não informa tenantId
    // (provisório até a remodelagem de tenants da etapa 3: PÚBLICO/AUTÔNOMO/CLÍNICA).
    PUBLIC_TENANT_SLUG: z.string().min(1).default('demo'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    // RNF-003: segredos com no mínimo 256 bits e nunca o valor de exemplo.
    for (const key of ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const) {
      const value = env[key];
      if (value === undefined) continue;
      if (value === DEFAULT_JWT_SECRET || value.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [key],
          message: `${key} precisa ter ao menos 32 caracteres em produção e não pode ser o valor de exemplo.`,
        });
      }
    }
    if (env.BCRYPT_COST < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BCRYPT_COST'],
        message: 'BCRYPT_COST mínimo em produção é 10.',
      });
    }
    if (env.CORS_ORIGIN === '*') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN não pode ser "*" em produção.',
      });
    }
  });

export const env = envSchema.parse(process.env);

export type Env = z.infer<typeof envSchema>;

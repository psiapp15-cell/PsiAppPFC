import 'dotenv/config';
import { z } from 'zod';

const DEFAULT_JWT_SECRET = 'troque-este-segredo-em-producao';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().default(3333),
    DATABASE_URL: z.string().optional(),
    JWT_SECRET: z.string().min(1).default(DEFAULT_JWT_SECRET),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    // Etapa 3: o refresh token deixou de ser JWT. É um valor aleatório opaco,
    // guardado como hash na tabela Session e enviado só em cookie httpOnly.
    // JWT_REFRESH_SECRET e JWT_REFRESH_EXPIRES_IN não são mais lidos.
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    // Cookie do refresh. Secure exige HTTPS (o navegador aceita em http://localhost).
    // Padrão: Secure só em produção.
    COOKIE_SECURE: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : String(v).toLowerCase() === 'true'),
      z.boolean().optional()
    ),
    // strict (doc). Front e API em domínios diferentes no deploy pedem "none" + Secure,
    // ou um proxy no front para a API ficar no mesmo domínio (preferível).
    COOKIE_SAMESITE: z.enum(['strict', 'lax', 'none']).default('strict'),
    // RNE-023: bloqueio do login após N tentativas erradas seguidas.
    LOGIN_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    LOGIN_LOCK_MINUTES: z.coerce.number().int().min(1).max(1440).default(15),
    // Fator de custo do bcrypt (doc RNF-003: 12; mínimo aceito em produção: 10).
    BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
    // Uma ou mais origens separadas por vírgula. Com cookie (etapa 3) o CORS usa
    // credenciais; "*" em desenvolvimento passa a refletir a origem que chamou.
    // Sem valor: http://localhost:5173 em desenvolvimento; obrigatório em produção.
    CORS_ORIGIN: z.string().optional(),
    // Tenant usado no cadastro público quando o front não informa tenantId
    // (provisório até a remodelagem de tenants da etapa 3: PÚBLICO/AUTÔNOMO/CLÍNICA).
    PUBLIC_TENANT_SLUG: z.string().min(1).default('demo'),
    // Etapa 4 (prontuário): chave AES-256 em base64 (32 bytes). Obrigatória em produção;
    // fora dela, sem valor, a API usa uma chave fixa de desenvolvimento.
    MEDICAL_RECORD_KEY: z.string().optional(),
    // RNF-013: requisições por minuto por IP, por rota. Login e cadastro usam o
    // limite menor (o bloqueio de conta do RNE-023 continua valendo por cima).
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).max(10_000).default(300),
    AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(3).max(1000).default(20),
    // Atrás de proxy (Render, Nginx) o IP real vem do X-Forwarded-For.
    // Informe quantos proxies confiar (0 = nenhum).
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
    // Recusa requisições que não chegaram por HTTPS (confere req.secure, que atrás
    // de proxy depende de TRUST_PROXY_HOPS). Padrão: ligado em produção.
    // Etapa 6 (deploy em um serviço): a API entrega também o build do front.
    // Padrão: ligado em produção. WEB_DIST_DIR muda a pasta (padrão ../frontend/dist).
    SERVE_WEB: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : String(v).toLowerCase() === 'true'),
      z.boolean().optional()
    ),
    WEB_DIST_DIR: z.string().optional(),
    // Definida pelo Render no serviço (https://<nome>.onrender.com). Com front e
    // API no mesmo domínio, vira o CORS_ORIGIN padrão.
    RENDER_EXTERNAL_URL: z.string().url().optional(),
    // E-mail transacional (RF-016, RF-023, RF-025). Sem chave, nada é enviado:
    // em desenvolvimento a mensagem aparece no console.
    RESEND_API_KEY: z.string().optional(),
    MAIL_FROM: z.preprocess(
      (v) => (v === '' ? undefined : v),
      z.string().default('PsiApp <onboarding@resend.dev>')
    ),
    // Endereço do site usado nos links dos e-mails.
    APP_URL: z.preprocess((v) => (v === '' ? undefined : v), z.string().url().optional()),
    ENFORCE_HTTPS: z.preprocess(
      (v) => (v === '' || v === undefined ? undefined : String(v).toLowerCase() === 'true'),
      z.boolean().optional()
    ),
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === 'production',
    ENFORCE_HTTPS: env.ENFORCE_HTTPS ?? env.NODE_ENV === 'production',
    SERVE_WEB: env.SERVE_WEB ?? env.NODE_ENV === 'production',
    CORS_ORIGIN:
      env.CORS_ORIGIN ||
      (env.NODE_ENV === 'production' ? (env.RENDER_EXTERNAL_URL ?? '') : 'http://localhost:5173'),
  }))
  .superRefine((env, ctx) => {
    // SameSite=None sem Secure é recusado pelos navegadores.
    if (env.COOKIE_SAMESITE === 'none' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SAMESITE'],
        message: 'COOKIE_SAMESITE="none" exige COOKIE_SECURE=true.',
      });
    }
    if (env.NODE_ENV !== 'production') return;
    // RNF-003: segredo com no mínimo 256 bits e nunca o valor de exemplo.
    if (env.JWT_SECRET === DEFAULT_JWT_SECRET || env.JWT_SECRET.length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['JWT_SECRET'],
        message: 'JWT_SECRET precisa ter ao menos 32 caracteres em produção e não pode ser o valor de exemplo.',
      });
    }
    if (!env.COOKIE_SECURE) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['COOKIE_SECURE'],
        message: 'Em produção o cookie de sessão precisa ser Secure (HTTPS).',
      });
    }
    if (env.BCRYPT_COST < 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['BCRYPT_COST'],
        message: 'BCRYPT_COST mínimo em produção é 10.',
      });
    }
    if (!env.MEDICAL_RECORD_KEY || Buffer.from(env.MEDICAL_RECORD_KEY, 'base64').length !== 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['MEDICAL_RECORD_KEY'],
        message: 'MEDICAL_RECORD_KEY precisa ser uma chave de 32 bytes em base64 em produção.',
      });
    }
    if (env.CORS_ORIGIN.trim() === '' || env.CORS_ORIGIN.split(',').some((o) => o.trim() === '*')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGIN'],
        message: 'CORS_ORIGIN precisa listar a(s) origem(ns) do front em produção (não pode ser vazio nem "*").',
      });
    }
  });

export const env = envSchema.parse(process.env);

export type Env = z.output<typeof envSchema>;

/**
 * Origem(ns) aceitas no CORS. Com credenciais o navegador não aceita "*", então
 * em desenvolvimento "*" vira `true` (o cors devolve a própria origem que chamou).
 */
export function corsOrigin(value: string): true | string[] {
  const list = value
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return list.length === 0 || list.includes('*') ? true : list;
}

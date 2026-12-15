import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { signAccessToken, verifyAccessToken } from '../src/shared/utils/jwt';
import { corsOrigin, env, envSchema } from '../src/config/env';

const identity = { sub: 'u1', role: 'PATIENT', tenantId: 't1', sid: 'fam1' };

describe('tokens tipados', () => {
  it('access é aceito como access', () => {
    const token = signAccessToken(identity);
    expect(verifyAccessToken(token)).toEqual(identity);
  });

  it('token sem sid (emitido antes da etapa 5) é recusado', () => {
    const legacy = jwt.sign({ sub: 'u1', role: 'PATIENT', tenantId: 't1', typ: 'access' }, env.JWT_SECRET, {
      expiresIn: '15m',
    });
    expect(() => verifyAccessToken(legacy)).toThrow();
  });

  it('algoritmo fixo: token "none" ou com outro algoritmo é recusado', () => {
    const body = { ...identity, typ: 'access' };
    const none = jwt.sign(body, '', { algorithm: 'none' } as jwt.SignOptions);
    expect(() => verifyAccessToken(none)).toThrow();
    const hs512 = jwt.sign(body, env.JWT_SECRET, { algorithm: 'HS512', expiresIn: '15m' });
    expect(() => verifyAccessToken(hs512)).toThrow();
  });

  it('refresh JWT antigo (typ refresh, etapa 2) é recusado como access', () => {
    const legacy = jwt.sign({ ...identity, typ: 'refresh' }, env.JWT_SECRET, { expiresIn: '7d' });
    expect(() => verifyAccessToken(legacy)).toThrow();
  });

  it('token antigo, sem o claim typ, é recusado', () => {
    const legacy = jwt.sign(identity, env.JWT_SECRET, { expiresIn: '7d' });
    expect(() => verifyAccessToken(legacy)).toThrow();
  });
});

describe('variáveis de ambiente em produção', () => {
  const strong = 'x'.repeat(40);

  it('recusa o segredo de exemplo, CORS aberto e bcrypt fraco', () => {
    const r = envSchema.safeParse({ NODE_ENV: 'production', BCRYPT_COST: '8' });
    expect(r.success).toBe(false);
    const paths = r.success ? [] : r.error.issues.map((i) => i.path[0]);
    expect(paths).toEqual(expect.arrayContaining(['JWT_SECRET', 'CORS_ORIGIN', 'BCRYPT_COST']));
  });

  it('recusa produção sem chave do prontuário ou com chave de tamanho errado', () => {
    const base = { NODE_ENV: 'production', JWT_SECRET: strong, CORS_ORIGIN: 'https://psiapp.example' };
    for (const MEDICAL_RECORD_KEY of [undefined, Buffer.alloc(16).toString('base64')]) {
      const r = envSchema.safeParse({ ...base, MEDICAL_RECORD_KEY });
      expect(r.success).toBe(false);
      expect(r.success ? [] : r.error.issues.map((i) => i.path[0])).toContain('MEDICAL_RECORD_KEY');
    }
  });

  it('aceita configuração forte', () => {
    const r = envSchema.safeParse({
      NODE_ENV: 'production',
      JWT_SECRET: strong,
      CORS_ORIGIN: 'https://psiapp.example',
      MEDICAL_RECORD_KEY: Buffer.alloc(32, 7).toString('base64'),
    });
    expect(r.success).toBe(true);
    // Em produção o cookie de sessão é Secure por padrão.
    expect(r.success && r.data.COOKIE_SECURE).toBe(true);
  });

  it('recusa cookie sem Secure em produção', () => {
    const r = envSchema.safeParse({
      NODE_ENV: 'production',
      JWT_SECRET: strong,
      CORS_ORIGIN: 'https://psiapp.example',
      COOKIE_SECURE: 'false',
    });
    expect(r.success).toBe(false);
  });

  it('em desenvolvimento os valores padrão continuam valendo', () => {
    expect(envSchema.safeParse({ NODE_ENV: 'development' }).success).toBe(true);
  });
});

describe('sessão e CORS (etapa 3)', () => {
  it('padrões de desenvolvimento: cookie sem Secure, SameSite strict, 5 tentativas, 15 min', () => {
    const r = envSchema.parse({ NODE_ENV: 'development' });
    expect(r.COOKIE_SECURE).toBe(false);
    expect(r.COOKIE_SAMESITE).toBe('strict');
    expect(r.LOGIN_MAX_ATTEMPTS).toBe(5);
    expect(r.LOGIN_LOCK_MINUTES).toBe(15);
    expect(r.SESSION_TTL_DAYS).toBe(7);
    expect(r.CORS_ORIGIN).toBe('http://localhost:5173');
  });

  it('SameSite=None exige Secure', () => {
    expect(envSchema.safeParse({ NODE_ENV: 'development', COOKIE_SAMESITE: 'none' }).success).toBe(false);
    expect(
      envSchema.safeParse({ NODE_ENV: 'development', COOKIE_SAMESITE: 'none', COOKIE_SECURE: 'true' })
        .success
    ).toBe(true);
  });

  it('CORS com credenciais: "*" vira reflexo da origem; lista separada por vírgula', () => {
    expect(corsOrigin('*')).toBe(true);
    expect(corsOrigin('http://localhost:5173, https://psiapp.example')).toEqual([
      'http://localhost:5173',
      'https://psiapp.example',
    ]);
  });
});

describe('variáveis antigas', () => {
  it('JWT_REFRESH_SECRET e JWT_REFRESH_EXPIRES_IN (etapa 2) não quebram o .env de quem já tinha', () => {
    const r = envSchema.safeParse({
      NODE_ENV: 'development',
      JWT_REFRESH_SECRET: '',
      JWT_REFRESH_EXPIRES_IN: '7d',
    });
    expect(r.success).toBe(true);
  });
});

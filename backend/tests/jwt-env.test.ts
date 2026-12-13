import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../src/shared/utils/jwt';
import { env, envSchema } from '../src/config/env';

const identity = { sub: 'u1', role: 'PATIENT', tenantId: 't1' };

describe('tokens tipados', () => {
  it('access só é aceito como access', () => {
    const token = signAccessToken(identity);
    expect(verifyAccessToken(token)).toEqual(identity);
    expect(() => verifyRefreshToken(token)).toThrow();
  });

  it('refresh só é aceito como refresh', () => {
    const token = signRefreshToken(identity);
    expect(verifyRefreshToken(token)).toEqual(identity);
    expect(() => verifyAccessToken(token)).toThrow();
  });

  it('token antigo, sem o claim typ, é recusado', () => {
    const legacy = jwt.sign(identity, env.JWT_SECRET, { expiresIn: '7d' });
    expect(() => verifyAccessToken(legacy)).toThrow();
    expect(() => verifyRefreshToken(legacy)).toThrow();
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

  it('aceita configuração forte', () => {
    const r = envSchema.safeParse({
      NODE_ENV: 'production',
      JWT_SECRET: strong,
      JWT_REFRESH_SECRET: strong + 'y',
      CORS_ORIGIN: 'https://psiapp.example',
    });
    expect(r.success).toBe(true);
  });

  it('em desenvolvimento os valores padrão continuam valendo', () => {
    expect(envSchema.safeParse({ NODE_ENV: 'development' }).success).toBe(true);
  });
});

describe('variáveis opcionais vazias', () => {
  it('JWT_REFRESH_SECRET vazio (como no .env.example) é tratado como ausente', () => {
    const r = envSchema.safeParse({ NODE_ENV: 'development', JWT_REFRESH_SECRET: '' });
    expect(r.success).toBe(true);
    expect(r.success && r.data.JWT_REFRESH_SECRET).toBeUndefined();
  });
});

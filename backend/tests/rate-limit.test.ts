import './nest-app';
import { afterEach, beforeEach, describe, it, expect } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { env } from '../src/config/env';

describe('limite de requisições (RNF-013)', () => {
  beforeEach(() => {
    process.env.THROTTLE_DISABLED = 'false';
  });
  afterEach(() => {
    process.env.THROTTLE_DISABLED = 'true';
  });

  it('login: tentativa acima do limite no mesmo minuto → 429 no formato padrão de erro', async () => {
    const http = () => request(app.getHttpServer());
    // Corpo inválido: barra na validação (400) sem tocar no banco, mas conta no limite.
    for (let i = 0; i < env.AUTH_RATE_LIMIT_PER_MINUTE; i++) {
      expect((await http().post('/api/auth/login').send({})).status).toBe(400);
    }
    const res = await http().post('/api/auth/login').send({});
    expect(res.status).toBe(429);
    expect(res.body).toMatchObject({ code: 'LIMITE_EXCEDIDO' });
    expect(res.body.message).toMatch(/muitas requisições/i);
  });
});

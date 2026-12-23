import './nest-app';
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { env } from '../src/config/env';
import { createApp } from '../src/bootstrap';

const NODE_ENV = env.NODE_ENV;
afterEach(() => {
  (env as { NODE_ENV: string }).NODE_ENV = NODE_ENV;
  vi.restoreAllMocks();
});

describe('Log estruturado (RNF-011)', () => {
  it('grava uma linha JSON com o requestId e sem dados pessoais', async () => {
    (env as { NODE_ENV: string }).NODE_ENV = 'development';
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const app = await createApp();
    const res = await request(app.getHttpServer())
      .get('/api/appointments/cmxzhq1m60036qtwins5950g0/x?email=maria@email.com')
      .set('x-request-id', 'teste-log-0001');
    await app.close();

    const lines = log.mock.calls.map((c) => String(c[0])).filter((l) => l.startsWith('{'));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0])).toMatchObject({
      method: 'GET',
      path: '/api/appointments/:id/x',
      status: res.status,
      requestId: 'teste-log-0001',
    });
    expect(lines[0]).not.toContain('maria');
  });
});

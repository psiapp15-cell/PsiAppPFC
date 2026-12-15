import './nest-app';
import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import { app } from './nest-app';
import { httpsOnlyMiddleware } from '../src/common/middleware/security';
import { signAccessToken } from '../src/shared/utils/jwt';

const http = () => request(app.getHttpServer());

describe('cabeçalhos de segurança', () => {
  it('CSP fechada, sem iframe, sem cache, sem x-powered-by', async () => {
    const res = await http().get('/health');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('erros também saem sem cache e sem detalhes internos', async () => {
    const res = await http().get('/api/rota-que-nao-existe');
    expect(res.status).toBe(404);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(JSON.stringify(res.body)).not.toMatch(/stack|node_modules|prisma/i);
  });
});

describe('corpo da requisição', () => {
  const token = signAccessToken({ sid: 'fam1', sub: 'u_psy', role: 'PSYCHOLOGIST', tenantId: 't1' });

  it('corpo acima de 64 KB → 413 no formato padrão', async () => {
    const res = await http()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.com', password: 'x'.repeat(70_000) }));
    expect(res.status).toBe(413);
    expect(res.body.code).toBeDefined();
    expect(res.body.message).not.toContain('xxxx');
  });

  it('JSON malformado → 400 sem ecoar o conteúdo', async () => {
    const res = await http()
      .post('/api/medical-records/patients/p1')
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/json')
      .send('{"content": "segredo clínico",');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toContain('segredo');
  });
});

describe('HTTPS obrigatório', () => {
  function run(secure: boolean, path = '/api/x') {
    const res = { statusCode: 200, body: undefined as unknown };
    const fake = {
      status(code: number) {
        res.statusCode = code;
        return fake;
      },
      json(body: unknown) {
        res.body = body;
        return fake;
      },
    };
    const next = vi.fn();
    httpsOnlyMiddleware({ secure, path, requestId: 'r1' } as never, fake as never, next);
    return { ...res, passed: next.mock.calls.length === 1 };
  }

  it('HTTP → 403 HTTPS_OBRIGATORIO; HTTPS passa; /health liberado para o balanceador', () => {
    const plain = run(false);
    expect(plain.passed).toBe(false);
    expect(plain.statusCode).toBe(403);
    expect(plain.body).toMatchObject({ code: 'HTTPS_OBRIGATORIO' });
    expect(run(true).passed).toBe(true);
    expect(run(false, '/health').passed).toBe(true);
  });
});

describe('log de erro não tratado', () => {
  it('em produção não grava a mensagem (pode conter dados pessoais)', async () => {
    const { AppErrorFilter } = await import('../src/common/filters/app-error.filter');
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const prev = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const json = vi.fn();
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status: () => ({ json }) }),
        getRequest: () => ({ requestId: 'r1' }),
      }),
    };
    new AppErrorFilter().catch(new Error('falhou para camila@email.com'), host as never);
    process.env.NODE_ENV = prev;
    expect(spy.mock.calls.flat().join(' ')).not.toContain('camila@email.com');
    expect(json.mock.calls[0][0]).toMatchObject({ statusCode: 500, message: 'Erro interno do servidor.' });
    spy.mockRestore();
  });
});

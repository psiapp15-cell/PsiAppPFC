import { afterAll, beforeAll, describe, it, expect } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createApp } from '../src/bootstrap';

// Deploy em um serviço só (Render): a API entrega o build do React.
let app: INestApplication;
let dir: string;
const http = () => request(app.getHttpServer());

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'psiapp-web-'));
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'console.log(1)');
  writeFileSync(join(dir, 'theme-init.js'), '/* tema */');
  writeFileSync(join(dir, '.env'), 'SEGREDO=1');
  app = await createApp({ webDir: dir });
});

afterAll(async () => {
  await app?.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('site servido pela API (mesmo domínio)', () => {
  it('rotas do React devolvem o index.html (recarregar a página funciona)', async () => {
    for (const path of ['/', '/login', '/patient/dashboard', '/psychologist/record']) {
      const res = await http().get(path).set('Accept', 'text/html');
      expect(res.status, path).toBe(200);
      expect(res.text).toContain('id="root"');
      expect(res.headers['cache-control']).toBe('no-cache');
    }
  });

  it('site tem CSP própria: scripts só da origem, sem inline, API na mesma origem', async () => {
    const csp = (await http().get('/login')).headers['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('arquivos com hash ficam em cache longo; outros não', async () => {
    const asset = await http().get('/assets/index-abc123.js');
    expect(asset.status).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await http().get('/theme-init.js')).headers['cache-control']).toBe('no-cache');
  });

  it('arquivo inexistente → 404 (não devolve o HTML no lugar de um .js)', async () => {
    const res = await http().get('/assets/apagado.js');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('id="root"');
  });

  it('arquivos ocultos não são servidos', async () => {
    const res = await http().get('/.env');
    expect(res.status).not.toBe(200);
    expect(res.text).not.toContain('SEGREDO');
  });

  it('API continua com cabeçalhos de API e JSON, mesmo com o site ligado', async () => {
    const health = await http().get('/health');
    expect(health.body.status).toBe('ativo');
    expect(health.headers['content-security-policy']).toContain("default-src 'none'");
    expect(health.headers['cache-control']).toBe('no-store');

    const missing = await http().get('/api/rota-inexistente');
    expect(missing.status).toBe(404);
    expect(missing.body.code).toBe('NAO_ENCONTRADO');

    const unauth = await http().get('/api/appointments/me');
    expect(unauth.status).toBe(401);
  });

  it('POST fora de /api não cai no index.html', async () => {
    const res = await http().post('/patient/dashboard').send({});
    expect(res.status).toBe(404);
  });
});

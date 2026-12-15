import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { env } from '../config/env';

/**
 * Deploy em um único serviço (Render, etapa 6): a API também entrega o site
 * React já compilado, no mesmo domínio. Assim o cookie de sessão
 * (SameSite=Strict, path /api/auth) funciona sem CORS nem proxy.
 *
 * - /api/* e /health: API (JSON), cabeçalhos fechados de API.
 * - /assets/*: arquivos com hash no nome, cache de 1 ano.
 * - qualquer outra rota sem extensão (ex.: /patient/dashboard): index.html,
 *   para o React Router resolver no navegador (SPA fallback).
 */

/** Pasta do build do front. Padrão: ../frontend/dist em relação ao backend. */
export function webDistDir(): string {
  // __dirname é backend/dist/web (build) ou backend/src/web (testes): três níveis até a raiz.
  const fromRepo = resolve(__dirname, '../../../frontend/dist');
  return env.WEB_DIST_DIR ? resolve(env.WEB_DIST_DIR) : fromRepo;
}

export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/') || path === '/health';
}

/** CSP do site: nenhum script inline; conexões só com a própria origem (a API é /api). */
export const WEB_CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  // O Mantine injeta <style> com as variáveis do tema.
  styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
  fontSrc: ["'self'", 'https://fonts.gstatic.com'],
  imgSrc: ["'self'", 'data:', 'https://images.unsplash.com'],
  connectSrc: ["'self'"],
  frameAncestors: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  objectSrc: ["'none'"],
};

export function webHelmet() {
  return helmet({
    contentSecurityPolicy: { useDefaults: false, directives: WEB_CSP_DIRECTIVES },
    frameguard: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    hsts: env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  });
}

/** Serve o front se o build existir. Devolve true quando ligou o site. */
export function mountWebApp(app: NestExpressApplication, dir = webDistDir()): boolean {
  const index = join(dir, 'index.html');
  if (!existsSync(index)) return false;

  app.useStaticAssets(dir, {
    index: false,
    // Sem listar pastas nem servir arquivos ocultos (.env, .git).
    dotfiles: 'deny',
    setHeaders: (res, filePath) => {
      const isHashedAsset = /[\\/]assets[\\/]/.test(filePath);
      res.setHeader('Cache-Control', isHashedAsset ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (isApiPath(req.path)) return next();
    // Arquivo inexistente (ex.: /assets/velho.js) segue para o 404 normal, não para o HTML.
    if (/\.[a-z0-9]+$/i.test(req.path)) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(index);
  });
  return true;
}

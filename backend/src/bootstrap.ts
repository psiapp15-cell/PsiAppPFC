import { NestFactory } from '@nestjs/core';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AppErrorFilter } from './common/filters/app-error.filter';
import { requestIdMiddleware } from './common/middleware/request-id';
import { requestLogMiddleware } from './common/middleware/request-log';
import { httpsOnlyMiddleware, noStoreMiddleware } from './common/middleware/security';
import { corsOrigin, env } from './config/env';
import { isApiPath, mountWebApp, webHelmet } from './web/web-app';

/** Corpo JSON máximo. O maior campo (registro de prontuário) tem 10.000 caracteres. */
export const JSON_BODY_LIMIT = '64kb';

export interface CreateAppOptions {
  /** Pasta do build do front a servir (testes). Sem valor: SERVE_WEB/WEB_DIST_DIR do ambiente. */
  webDir?: string;
}

export async function createApp(options: CreateAppOptions = {}): Promise<INestApplication> {
  // bodyParser próprio (abaixo) para fixar o limite de tamanho do corpo.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
  });
  // Sem isso, atrás de proxy todos os clientes teriam o mesmo IP no limite de requisições.
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(requestIdMiddleware);
  if (env.NODE_ENV !== 'test') {
    app.use((req: Request, res: Response, next: NextFunction) =>
      isApiPath(req.path) ? requestLogMiddleware(req, res, next) : next()
    );
  }
  if (env.ENFORCE_HTTPS) app.use(httpsOnlyMiddleware);
  // API só devolve JSON: CSP fecha tudo, sem iframe (clickjacking), sem referrer.
  // O site (quando servido junto, etapa 6) tem a CSP própria dele.
  const apiHeaders = helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
  });
  const siteHeaders = webHelmet();
  app.use((req: Request, res: Response, next: NextFunction) =>
    isApiPath(req.path) ? apiHeaders(req, res, next) : siteHeaders(req, res, next)
  );
  // Respostas com dados pessoais e de saúde não ficam em cache de navegador ou proxy.
  app.use((req: Request, res: Response, next: NextFunction) =>
    isApiPath(req.path) ? noStoreMiddleware(req, res, next) : next()
  );
  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: JSON_BODY_LIMIT, extended: false });
  // Etapa 3: o refresh token chega em cookie httpOnly (rotas /api/auth).
  app.use(cookieParser());
  // credentials: true deixa o navegador enviar e gravar o cookie de sessão.
  app.enableCors({
    origin: corsOrigin(env.CORS_ORIGIN),
    credentials: true,
    exposedHeaders: ['x-request-id'],
    maxAge: 600,
  });
  app.setGlobalPrefix('api', {
    exclude: [{ path: 'health', method: RequestMethod.GET }],
  });
  app.useGlobalFilters(new AppErrorFilter());
  // Deploy em um serviço só: entrega o build do React (se existir) no mesmo domínio.
  if (options.webDir ? mountWebApp(app, options.webDir) : env.SERVE_WEB && mountWebApp(app)) {
    console.log('[web] servindo o front compilado no mesmo domínio da API.');
  }

  await app.init();
  return app;
}

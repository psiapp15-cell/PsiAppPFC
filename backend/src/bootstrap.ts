import { NestFactory } from '@nestjs/core';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { AppErrorFilter } from './common/filters/app-error.filter';
import { requestIdMiddleware } from './common/middleware/request-id';
import { httpsOnlyMiddleware, noStoreMiddleware } from './common/middleware/security';
import { corsOrigin, env } from './config/env';

/** Corpo JSON máximo. O maior campo (registro de prontuário) tem 10.000 caracteres. */
export const JSON_BODY_LIMIT = '64kb';

export async function createApp(): Promise<INestApplication> {
  // bodyParser próprio (abaixo) para fixar o limite de tamanho do corpo.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    bodyParser: false,
  });
  // Sem isso, atrás de proxy todos os clientes teriam o mesmo IP no limite de requisições.
  if (env.TRUST_PROXY_HOPS > 0) app.set('trust proxy', env.TRUST_PROXY_HOPS);

  app.use(requestIdMiddleware);
  if (env.ENFORCE_HTTPS) app.use(httpsOnlyMiddleware);
  // API só devolve JSON: CSP fecha tudo, sem iframe (clickjacking), sem referrer.
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"], baseUri: ["'none'"] },
      },
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginResourcePolicy: { policy: 'same-site' },
      hsts: env.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    })
  );
  // Respostas com dados pessoais e de saúde não ficam em cache de navegador ou proxy.
  app.use(noStoreMiddleware);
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

  await app.init();
  return app;
}

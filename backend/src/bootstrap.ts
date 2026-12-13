import { NestFactory } from '@nestjs/core';
import { RequestMethod, type INestApplication } from '@nestjs/common';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { AppErrorFilter } from './common/filters/app-error.filter';
import { requestIdMiddleware } from './common/middleware/request-id';
import { corsOrigin, env } from './config/env';

export async function createApp(): Promise<INestApplication> {
  const app = await NestFactory.create(AppModule, { logger: false });

  app.use(requestIdMiddleware);
  app.use(helmet());
  // Etapa 3: o refresh token chega em cookie httpOnly (rotas /api/auth).
  app.use(cookieParser());
  // credentials: true deixa o navegador enviar e gravar o cookie de sessão.
  app.enableCors({
    origin: corsOrigin(env.CORS_ORIGIN),
    credentials: true,
    exposedHeaders: ['x-request-id'],
  });
  app.setGlobalPrefix('api', {
    exclude: [{ path: 'health', method: RequestMethod.GET }],
  });
  app.useGlobalFilters(new AppErrorFilter());

  await app.init();
  return app;
}

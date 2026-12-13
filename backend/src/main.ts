import 'reflect-metadata';
import { createApp } from './bootstrap';
import { env } from './config/env';
import { startExpirationJob } from './jobs/expiration';

async function bootstrap() {
  const app = await createApp();
  await app.listen(env.PORT);
  // Rotina de expiração de solicitações pendentes (RNE-014).
  startExpirationJob();
  console.log(`PsiApp API ouvindo em http://localhost:${env.PORT}/api`);
}

bootstrap();

import { beforeEach, vi } from 'vitest';
import { resetPrismaMock, type PrismaMock } from './helpers/prisma-mock';

// Todos os testes usam o Prisma mockado (unidade e HTTP). Nada acessa banco.
vi.mock('../src/shared/prisma/prismaClient', async () => {
  const { createPrismaMock } = await import('./helpers/prisma-mock');
  return { prisma: createPrismaMock() };
});

beforeEach(async () => {
  const { prisma } = await import('../src/shared/prisma/prismaClient');
  resetPrismaMock(prisma as unknown as PrismaMock);
});

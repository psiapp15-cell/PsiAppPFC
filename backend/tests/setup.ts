import { beforeEach, vi } from 'vitest';

// Limite de requisições desligado na suíte (muitas chamadas seguidas do mesmo IP);
// tests/rate-limit.test.ts liga de novo para testar.
process.env.THROTTLE_DISABLED = 'true';
import { resetPrismaMock, type PrismaMock } from './helpers/prisma-mock';

// Todos os testes usam o Prisma mockado (unidade e HTTP). Nada acessa banco.
vi.mock('../src/shared/prisma/prismaClient', async () => {
  const { createPrismaMock } = await import('./helpers/prisma-mock');
  return { prisma: createPrismaMock() };
});

beforeEach(async () => {
  const { prisma } = await import('../src/shared/prisma/prismaClient');
  const db = prisma as unknown as PrismaMock;
  resetPrismaMock(db);
  // JwtAuthGuard confere a sessão do token no banco. Por padrão a sessão está
  // ativa; os testes de revogação sobrescrevem com null.
  db.session.findFirst.mockResolvedValue({ id: 's_ativa' });
});

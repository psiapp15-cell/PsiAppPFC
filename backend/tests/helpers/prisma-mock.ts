import { vi, type Mock } from 'vitest';

/**
 * Mock do cliente Prisma usado em todos os testes (registrado em tests/setup.ts).
 * Os testes não acessam banco; a integração real fica em scripts/test-neon-integration.mjs.
 */
const METHODS = [
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'findMany',
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
  'count',
] as const;

const MODELS = [
  'tenant',
  'user',
  'patientProfile',
  'psychologistProfile',
  'availability',
  'appointment',
  'therapeuticBond',
  'medicalRecord',
  'message',
  'notification',
  'auditLog',
  'session',
  'passwordReset',
  'consent',
  'tenantInvite',
  'recordAccessRequest',
] as const;

export type ModelMock = Record<(typeof METHODS)[number], Mock>;

export type PrismaMock = Record<(typeof MODELS)[number], ModelMock> & {
  $transaction: Mock;
  $disconnect: Mock;
  $connect: Mock;
};

function modelMock(): ModelMock {
  return Object.fromEntries(METHODS.map((m) => [m, vi.fn()])) as ModelMock;
}

function wireTransaction(mock: PrismaMock) {
  // Transação interativa: o callback recebe o próprio mock como `tx`.
  mock.$transaction.mockImplementation(async (arg: unknown) =>
    typeof arg === 'function'
      ? (arg as (tx: PrismaMock) => unknown)(mock)
      : Promise.all(arg as Promise<unknown>[])
  );
  mock.$disconnect.mockResolvedValue(undefined);
  mock.$connect.mockResolvedValue(undefined);
}

export function createPrismaMock(): PrismaMock {
  const mock = Object.fromEntries(MODELS.map((m) => [m, modelMock()])) as unknown as PrismaMock;
  mock.$transaction = vi.fn();
  mock.$disconnect = vi.fn();
  mock.$connect = vi.fn();
  wireTransaction(mock);
  return mock;
}

export function resetPrismaMock(mock: PrismaMock) {
  for (const model of MODELS) {
    for (const method of METHODS) mock[model][method].mockReset();
  }
  mock.$transaction.mockReset();
  mock.$disconnect.mockReset();
  mock.$connect.mockReset();
  wireTransaction(mock);
}

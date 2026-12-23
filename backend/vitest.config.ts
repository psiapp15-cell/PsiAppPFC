import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Piso abaixo do valor atual: o CI falha se a cobertura cair.
    coverage: { include: ['src/**'], reporter: ['text-summary', 'json-summary'], thresholds: { lines: 85, branches: 85 } },
    env: {
      NODE_ENV: 'test',
      // Custo baixo só nos testes, para o bcrypt não deixar a suíte lenta.
      BCRYPT_COST: '4',
    },
  },
});

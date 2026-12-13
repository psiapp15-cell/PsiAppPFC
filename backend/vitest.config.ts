import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    env: {
      NODE_ENV: 'test',
      // Custo baixo só nos testes, para o bcrypt não deixar a suíte lenta.
      BCRYPT_COST: '4',
    },
  },
});

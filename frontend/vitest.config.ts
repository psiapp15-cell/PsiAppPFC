import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

// Configuração de testes separada do vite.config.ts para não afetar o build.
// O setup.ts registra o jest-dom e os mocks de APIs do navegador usadas pelo Mantine.
export default defineConfig((configEnv) =>
  mergeConfig(
  viteConfig(configEnv),
  defineConfig({
    test: {
      globals: true,
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      css: false,
    },
  })
  )
);

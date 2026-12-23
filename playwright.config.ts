import { defineConfig, devices } from '@playwright/test';

// Pré-requisitos: API + site compilados no mesmo endereço, banco migrado e com seed.
// O log da API (NODE_ENV=development) traz os e-mails que seriam enviados: MAIL_LOG.
const channel = process.env.E2E_CHANNEL || undefined;

export default defineConfig({
  testDir: 'e2e',
  // Os cenários criam as próprias contas, então podem rodar ao mesmo tempo.
  fullyParallel: true,
  workers: 3,
  timeout: 90_000,
  // O CI divide a CPU entre navegadores, banco e bcrypt: uma resposta pode passar de 5 s (padrão).
  expect: { timeout: 15_000 },
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.API_BASE ?? 'http://localhost:3333',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'computador', use: { ...devices['Desktop Chrome'], channel } },
    { name: 'celular', use: { ...devices['Pixel 7'], channel }, testMatch: /acessibilidade/ },
    // Outros motores e a menor largura aceita (RNF-006): E2E_ALL=1.
    ...(process.env.E2E_ALL
      ? [
          { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
          { name: 'webkit', use: { ...devices['Desktop Safari'] } },
          { name: 'tela-320', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 320, height: 640 } }, testMatch: /acessibilidade/ },
          { name: 'tela-1920', use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1920, height: 1080 } }, testMatch: /acessibilidade/ },
        ]
      : []),
  ],
});

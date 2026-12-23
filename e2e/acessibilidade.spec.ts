import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { acceptTerms, signIn } from './helpers';

// Regras automáticas do axe para WCAG 2.1 A e AA. Não substituem avaliação com pessoas.
async function audit(page: Page, path: string) {
  await page.goto(path);
  // Tela montada e sem blocos de carregamento.
  await expect(page.locator('h1, p, button').filter({ visible: true }).first()).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('.mantine-Skeleton-root')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const found = violations.map((v) => `${v.impact} ${v.id} (${v.nodes.length}): ${v.nodes[0].target} ${v.nodes[0].any[0]?.message ?? ''}`);
  expect.soft(found, path).toEqual([]);
  // Nenhuma tela pode rolar para o lado.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect.soft(overflow, `${path}: rolagem lateral`).toBeLessThanOrEqual(1);
}

const AREAS: [string, string | null, string[]][] = [
  ['públicas', null, ['/', '/login', '/register', '/register-clinic', '/forgot-password', '/terms', '/privacy']],
  ['do paciente', 'camila.souza@email.com', ['/patient/dashboard', '/patient/search', '/patient/appointments/pendentes', '/patient/messages', '/patient/history', '/patient/account']],
  ['do psicólogo', 'ana.costa@email.com', ['/psychologist/dashboard', '/psychologist/requests', '/psychologist/schedule', '/psychologist/availability', '/psychologist/messages', '/psychologist/record', '/psychologist/history', '/psychologist/account']],
  ['da clínica', 'gestao@email.com', ['/clinic/team', '/clinic/agenda', '/clinic/audit', '/clinic/account']],
];

for (const [area, email, paths] of AREAS) {
  test(`telas ${area} sem falhas automáticas de WCAG 2.1 AA`, async ({ page, request }) => {
    if (email) {
      await acceptTerms(request, email, '123456');
      await signIn(page, email, '123456');
    }
    for (const path of paths) await audit(page, path);
  });
}

import { expect, test } from '@playwright/test';
import { PASSWORD, uniqueEmail } from './helpers';

test('clínica convida, profissional entra e a auditoria registra', async ({ page, browser }) => {
  await page.goto('/register-clinic');
  await page.getByLabel('Nome da clínica').fill('Clínica E2E');
  await page.getByLabel('Seu nome').fill('Gestão E2E');
  await page.getByLabel('E-mail').fill(uniqueEmail('gestao'));
  await page.getByLabel('Senha').fill(PASSWORD);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Cadastrar clínica' }).click();
  await expect(page).toHaveURL(/\/clinic\/team$/);

  const invited = uniqueEmail('convidada');
  await page.getByLabel('E-mail do psicólogo').fill(invited);
  await page.getByRole('button', { name: 'Convidar' }).click();
  const link = await page.getByRole('status').locator('code').innerText();

  const other = await browser.newContext();
  const guest = await other.newPage();
  await guest.goto(link);
  await guest.getByLabel('Nome completo').fill('Convidada E2E');
  await guest.getByLabel('E-mail').fill(invited);
  await guest.getByLabel('CRP').fill('09/54321');
  await guest.getByLabel(/^Senha/).fill(PASSWORD);
  await guest.getByLabel('Confirmar senha').fill(PASSWORD);
  await guest.getByRole('checkbox', { name: /li e aceito/i }).check();
  await guest.getByRole('button', { name: 'Criar conta' }).click();
  await expect(guest).toHaveURL(/\/psychologist\/dashboard$/);
  await other.close();

  await page.reload();
  await page.getByRole('button', { name: 'Desativar Convidada E2E' }).click();
  await expect(page.getByText('Desativado')).toBeVisible();

  await page.goto('/clinic/audit');
  await expect(page.getByRole('cell', { name: 'Profissional desativado' })).toBeVisible();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  expect((await download).suggestedFilename()).toBe('auditoria.csv');
});

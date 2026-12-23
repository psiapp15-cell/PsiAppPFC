import { expect, test } from '@playwright/test';
import { PASSWORD, newPsychologist, signIn, uniqueEmail } from './helpers';

test('do cadastro à consulta confirmada', async ({ page, browser, request }) => {
  const stamp = Date.now();
  const city = `Cidade ${stamp}`;
  const psychologist = await newPsychologist(request, `Dra. Teste ${stamp}`, city);

  // Cadastro pela tela; sem aceitar os termos não passa (RF-001, RF-021).
  await page.goto('/register');
  await page.getByLabel('Nome completo').fill('Paciente Jornada');
  await page.getByLabel('E-mail').fill(uniqueEmail('jornada'));
  await page.getByLabel('Data de nascimento').fill('1995-03-20');
  await page.getByLabel(/^Senha/).fill(PASSWORD);
  await page.getByLabel('Confirmar senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('É preciso aceitar para criar a conta.')).toBeVisible();
  await page.getByRole('checkbox', { name: /li e aceito/i }).check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/patient\/dashboard$/);

  // Busca por cidade e valor (RF-006) e solicitação (RF-005).
  await page.goto('/patient/search');
  await page.getByLabel('Cidade').fill(city);
  await expect(page.getByText('1 profissional encontrado')).toBeVisible();
  await expect(page.getByText('R$ 120')).toBeVisible();
  await page.getByRole('button', { name: 'Ver perfil' }).click();
  await page.getByText('10:00').click();
  await page.getByRole('button', { name: 'Solicitar consulta' }).click();
  await page.getByRole('button', { name: 'Confirmar solicitação' }).click();
  await expect(page).toHaveURL(/pendentes$/);
  await expect(page.getByText(psychologist.name).first()).toBeVisible();

  // O psicólogo aceita em outra sessão (RF-012).
  const other = await browser.newContext();
  const psyPage = await other.newPage();
  await signIn(psyPage, psychologist.email);
  await expect(psyPage.getByText('Indicadores')).toBeVisible();
  await psyPage.goto('/psychologist/requests');
  await psyPage.getByRole('button', { name: /aceitar/i }).first().click();
  await expect(psyPage.getByText('Paciente Jornada')).toHaveCount(0);
  await other.close();

  // O paciente vê a confirmação e o acompanhamento (RF-013, RF-020).
  await page.goto('/patient/appointments/confirmadas');
  await expect(page.getByText(psychologist.name).first()).toBeVisible();
  await page.goto('/patient/account');
  await page.getByRole('button', { name: 'Pedir prontuário' }).click();
  await expect(page.getByText(/Prontuário pedido, até/)).toBeVisible();
});

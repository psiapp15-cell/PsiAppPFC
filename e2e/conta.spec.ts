import { expect, test } from '@playwright/test';
import { PASSWORD, newPatient, resetLink, signIn } from './helpers';

test('recupera a senha pelo link do e-mail, que só vale uma vez', async ({ page, request }) => {
  const name = `Recupera ${Date.now()}`;
  const { email } = await newPatient(request, name);
  await page.goto('/login');
  await page.getByText('Esqueci minha senha').click();
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByText('Se houver uma conta')).toBeVisible();

  const link = await resetLink(name);
  await page.goto(link);
  await page.getByLabel('Nova senha', { exact: true }).fill('outraSenha9');
  await page.getByLabel('Confirme a nova senha').fill('outraSenha9');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await signIn(page, email, 'outraSenha9');
  await expect(page).toHaveURL(/\/patient\/dashboard$/);

  await page.goto('/');
  await page.goto(link);
  await page.getByLabel('Nova senha', { exact: true }).fill('terceira99');
  await page.getByLabel('Confirme a nova senha').fill('terceira99');
  await page.getByRole('button', { name: 'Salvar nova senha' }).click();
  await expect(page.getByText(/link inválido ou expirado/i)).toBeVisible();
});

test('edita os dados e exclui a conta', async ({ page, request }) => {
  const { email } = await newPatient(request);
  await signIn(page, email);
  await page.goto('/patient/account');
  await page.getByLabel('Nome completo').fill('Nome Corrigido');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Dados salvos')).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Nome completo')).toHaveValue('Nome Corrigido');

  await page.getByRole('button', { name: 'Excluir conta' }).click();
  await page.getByLabel('Confirme sua senha').fill(PASSWORD);
  await page.getByRole('button', { name: 'Excluir minha conta' }).click();
  await expect(page).toHaveURL(/\/login$/);
  const res = await request.post('/api/auth/login', { data: { email, password: PASSWORD } });
  expect(res.status()).toBe(401);
});

test('cada perfil fica na própria área', async ({ page, request }) => {
  await page.goto('/clinic/team');
  await expect(page).toHaveURL(/\/login$/);
  const { email } = await newPatient(request);
  await signIn(page, email);
  for (const path of ['/psychologist/record', '/clinic/audit']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/patient\/dashboard$/);
  }
});

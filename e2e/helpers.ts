import { readFileSync } from 'node:fs';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const PASSWORD = 'senha1234';
let seq = 0;
export const uniqueEmail = (prefix: string) => `${prefix}+${Date.now()}-${process.pid}-${(seq += 1)}@psiapp.dev`;

export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

async function post(request: APIRequestContext, path: string, data: object, token?: string) {
  const res = await request.post(`/api${path}`, { data, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBeTruthy();
  return res.json();
}

/** Contas do seed nasceram antes do aceite: registra-o para a janela não cobrir as telas. */
export async function acceptTerms(request: APIRequestContext, email: string, password: string) {
  const { accessToken } = await post(request, '/auth/login', { email, password });
  await post(request, '/users/me/consents', {}, accessToken);
}

/** Paciente novo, criado pela API para o cenário começar já com a conta pronta. */
export async function newPatient(request: APIRequestContext, name = 'Paciente E2E') {
  const email = uniqueEmail('paciente');
  await post(request, '/auth/register', {
    name, email, password: PASSWORD, role: 'PATIENT', birthDate: '1995-03-20', acceptTerms: true,
  });
  return { name, email };
}

/** Psicólogo novo com um horário livre daqui a três dias. */
export async function newPsychologist(request: APIRequestContext, name: string, city: string) {
  const email = uniqueEmail('psicologo');
  await post(request, '/auth/register', {
    name, email, password: PASSWORD, role: 'PSYCHOLOGIST', crp: '09/12345', specialty: 'Ansiedade',
    city, state: 'GO', sessionPriceCents: 12000, acceptTerms: true,
  });
  const { accessToken } = await post(request, '/auth/login', { email, password: PASSWORD });
  const date = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  await post(request, '/scheduling', { date, time: '10:00', modality: 'ONLINE' }, accessToken);
  return { name, email };
}

/** Último link de redefinição de senha que a API "enviou" (aparece no log em desenvolvimento). */
export async function resetLink(name: string): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(() => {
      const mail = readFileSync(process.env.MAIL_LOG!, 'utf8').split('[e-mail]').filter((m) => m.includes(`Olá, ${name}.`)).at(-1);
      link = mail?.match(/\/reset-password#\S+/)?.[0];
      return link;
    })
    .toBeTruthy();
  return link!;
}

/**
 * Uma consulta confirmada e uma pendente entre as contas do seed: as telas são verificadas com
 * notificações, vínculo e agenda preenchidos, e não só no estado vazio.
 */
export async function fillDemoData(request: APIRequestContext) {
  const login = async (email: string) => (await post(request, '/auth/login', { email, password: '123456' })).accessToken as string;
  const [ana, camila] = [await login('ana.costa@email.com'), await login('camila.souza@email.com')];
  const date = new Date(Date.now() + 20 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  // Horário aleatório: os projetos rodam ao mesmo tempo e não podem disputar o mesmo.
  const two = (max: number) => String(Math.floor(Math.random() * max)).padStart(2, '0');
  const book = async () => {
    const slot = await post(request, '/scheduling', { date, time: `${two(24)}:${two(60)}`, modality: 'ONLINE' }, ana);
    return post(request, '/appointments', { availabilityId: slot.id, notes: 'Primeira consulta' }, camila);
  };
  await book();
  const appointment = await book();
  const res = await request.patch(`/api/appointments/${appointment.id}/accept`, { headers: { Authorization: `Bearer ${ana}` } });
  expect(res.ok(), await res.text()).toBeTruthy();
}

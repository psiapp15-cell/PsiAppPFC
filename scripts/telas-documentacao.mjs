/**
 * Telas do sistema para a documentação, com API e banco de verdade.
 * Uso: API_BASE=http://localhost:3333 node scripts/telas-documentacao.mjs <pasta>
 * Requer banco com seed (senha padrão de desenvolvimento). Cria dados de exemplo.
 */
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const base = process.env.API_BASE ?? 'http://localhost:3333';
const out = process.argv[2] ?? 'docs/prints/doc';
mkdirSync(out, { recursive: true });

async function api(method, path, body, token) {
  const res = await fetch(`${base}/api${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const ACCOUNTS = { patient: 'camila.souza@email.com', psychologist: 'ana.costa@email.com', clinic: 'gestao@email.com' };
const tokens = {};
for (const [role, email] of Object.entries(ACCOUNTS)) {
  tokens[role] = (await api('POST', '/auth/login', { email, password: '123456' })).accessToken;
  await api('POST', '/users/me/consents', {}, tokens[role]);
}

// Uma consulta confirmada, uma pendente, uma cancelada, uma mensagem e um registro de prontuário.
const { items } = await api('GET', '/psychologists', null, tokens.patient);
const ana = items.find((p) => p.user.name === 'Dra. Ana Costa');
const book = (i) => api('POST', '/appointments', { availabilityId: ana.availabilities[i].id }, tokens.patient);
const first = await book(0);
await api('PATCH', `/appointments/${first.id}/accept`, null, tokens.psychologist);
await book(1);
const third = await book(2);
await api('PATCH', `/appointments/${third.id}/cancel`, { reason: 'Imprevisto no trabalho' }, tokens.patient);
await api('POST', '/messages', { recipientId: ana.user.id, subject: 'Horário', body: 'Olá! Confirmado para o horário combinado?' }, tokens.patient);
await api('POST', '/tenants/me/invites', { email: 'nova.psicologa@exemplo.com' }, tokens.clinic);

const SCREENS = {
  '': [['login', '/login'], ['cadastro', '/register'], ['termos', '/terms'], ['recuperar-senha', '/forgot-password']],
  patient: [
    ['paciente-painel', '/patient/dashboard'],
    ['busca', '/patient/search'],
    ['perfil-psicologo', `/patient/psychologist/${ana.id}`],
    ['consultas', '/patient/appointments/confirmadas'],
    ['historico', '/patient/history'],
    ['minha-conta', '/patient/account'],
  ],
  psychologist: [
    ['psicologo-painel', '/psychologist/dashboard'],
    ['solicitacoes', '/psychologist/requests'],
    ['disponibilidade', '/psychologist/availability'],
    ['agenda', '/psychologist/schedule'],
    ['mensagens', '/psychologist/messages'],
    ['prontuario', '/psychologist/record'],
    ['psicologo-conta', '/psychologist/account'],
  ],
  clinic: [
    ['clinica-equipe', '/clinic/team'],
    ['clinica-agenda', '/clinic/agenda'],
    ['clinica-auditoria', '/clinic/audit'],
  ],
};

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const shoot = async (page, name, path) => {
  await page.goto(base + path);
  await page.waitForTimeout(700);
  await page.locator('.mantine-Skeleton-root').first().waitFor({ state: 'detached' }).catch(() => {});
  await page.screenshot({ path: join(out, `${name}.png`) });
};
await Promise.all(
  Object.entries(SCREENS).map(async ([role, screens]) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1.5, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
    const page = await context.newPage();
    if (role) {
      await page.goto(`${base}/login`);
      await page.getByLabel('E-mail').fill(ACCOUNTS[role]);
      await page.getByLabel('Senha').fill('123456');
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await page.waitForURL((u) => !u.pathname.endsWith('/login'));
    }
    for (const [name, path] of screens) await shoot(page, name, path);
    if (role === 'patient') {
      await page.setViewportSize({ width: 390, height: 800 });
      await shoot(page, 'celular-busca', '/patient/search');
    }
  })
);
await browser.close();
console.log(`Telas salvas em ${out}`);

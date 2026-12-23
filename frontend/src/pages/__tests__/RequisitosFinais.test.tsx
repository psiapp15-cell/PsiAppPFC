import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

vi.mock('../../config/runtime', () => ({ USE_MOCKS: false, API_URL: 'http://api.test/api', TENANT_ID: undefined }));

import { renderWithProviders } from '../../test/renderWithProviders';
import { ConsentGate } from '../../components/layout/ConsentGate';
import { IndicatorsCard, formatIndicator } from '../../components/dashboard/IndicatorsCard';
import { AppRoutes } from '../../routes/AppRoutes';
import { useAuthStore } from '../../stores/authStore';
import type { UserRole } from '../../types';
import { Account } from '../Account';
import { ClinicAudit } from '../ClinicAudit';
import { ClinicAgenda } from '../ClinicAgenda';
import { ClinicTeam } from '../ClinicTeam';
import { ForgotPassword } from '../ForgotPassword';
import { History } from '../History';
import { Register } from '../Register';
import { RegisterClinic } from '../RegisterClinic';
import { ResetPassword } from '../ResetPassword';

type Reply = unknown | ((body: unknown, url: URL) => unknown);
interface Call { key: string; body: unknown; url: URL }
let calls: Call[] = [];

/** API falsa: "MÉTODO /caminho" → resposta. Rota não declarada falha o teste. */
function api(routes: Record<string, Reply>) {
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const url = new URL(input);
    const key = `${init.method ?? 'GET'} ${url.pathname.replace('/api', '')}`;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ key, body, url });
    if (!(key in routes)) throw new Error(`rota não simulada: ${key}`);
    const route = routes[key];
    const data = typeof route === 'function' ? route(body, url) : route;
    if (data instanceof Response) return data;
    return new Response(typeof data === 'string' ? data : JSON.stringify(data ?? null), { status: 200 });
  }));
}
const error = (status: number, message: string, code = 'X') =>
  new Response(JSON.stringify({ message, code }), { status });
const called = (key: string) => calls.filter((c) => c.key === key);

function signedAs(role: UserRole) {
  useAuthStore.setState({ user: { id: 'u1', name: 'Pessoa Teste', email: 'p@ex.com', role }, isAuthenticated: true });
}

const patient = {
  id: 'u1', name: 'Camila Souza', email: 'camila@ex.com', emailReminders: true,
  patientProfile: { phone: null, birthDate: null }, psychologistProfile: null, pendingDocuments: [],
};
const psychologist = {
  ...patient, name: 'Ana', patientProfile: null,
  psychologistProfile: {
    crp: '06/123456', specialty: 'Ansiedade', approach: null, bio: null, sessionPriceCents: 15000,
    city: 'Anápolis', state: 'GO', ageRange: null, careNotes: null,
  },
};

beforeEach(() => { calls = []; });
afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ user: null, isAuthenticated: false });
});

describe('recuperação de senha (RF-016)', () => {
  it('pede o link e mostra a resposta da API', async () => {
    api({ 'POST /auth/forgot-password': { message: 'Se houver uma conta...' } });
    renderWithProviders(<ForgotPassword />);
    await userEvent.type(screen.getByLabelText(/e-mail/i), 'camila@ex.com');
    await userEvent.click(screen.getByRole('button', { name: 'Enviar link' }));
    expect(await screen.findByText('Se houver uma conta...')).toBeInTheDocument();
  });

  it('usa o token do fragmento da URL e recusa senha fraca antes de enviar', async () => {
    api({ 'POST /auth/reset-password': () => error(400, 'Link inválido ou expirado. Peça um novo.') });
    renderWithProviders(<ResetPassword />, { route: '/reset-password#token-do-email' });
    const [first, second] = [screen.getByLabelText('Nova senha'), screen.getByLabelText('Confirme a nova senha')];
    await userEvent.type(first, 'curta');
    await userEvent.type(second, 'curta');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(calls).toHaveLength(0);
    await userEvent.clear(first);
    await userEvent.clear(second);
    await userEvent.type(first, 'novaSenha9');
    await userEvent.type(second, 'novaSenha9');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText(/link inválido ou expirado/i)).toBeInTheDocument();
    expect(calls[0].body).toEqual({ token: 'token-do-email', newPassword: 'novaSenha9' });
  });

  it('sem token não deixa enviar', () => {
    renderWithProviders(<ResetPassword />, { route: '/reset-password' });
    expect(screen.getByRole('button', { name: 'Salvar nova senha' })).toBeDisabled();
  });
});

describe('cadastro por convite e por link da clínica (RF-023)', () => {
  it('convite esconde a escolha de perfil', () => {
    renderWithProviders(<Register />, { route: '/register#convite=abc' });
    expect(screen.queryByText('Sou Paciente')).not.toBeInTheDocument();
    expect(screen.getByLabelText(/crp/i)).toBeInTheDocument();
  });

  it('clínica exige aceite dos termos', async () => {
    renderWithProviders(<RegisterClinic />);
    await userEvent.click(screen.getByRole('button', { name: 'Cadastrar clínica' }));
    expect(await screen.findByText('É preciso aceitar para continuar.')).toBeInTheDocument();
    expect(calls).toHaveLength(0);
  });
});

describe('minha conta (RF-009, RF-017, RF-020, RF-022)', () => {
  const base = {
    'GET /users/me/account': patient,
    'GET /therapeutic-bonds/mine': [
      { id: 'b1', status: 'ACTIVE', startedAt: '2026-12-01T12:00:00Z', psychologistId: 'psy1', psychologist: { specialty: null, user: { name: 'Dra. Ana' } } },
    ],
    'GET /users/me/record-requests': [],
  };

  it('paciente salva só os campos dele', async () => {
    api({ ...base, 'PATCH /users/me': (b: unknown) => ({ ...patient, ...(b as object) }) });
    renderWithProviders(<Account />);
    await userEvent.type(await screen.findByLabelText('Telefone'), '(62) 99999-0000');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(called('PATCH /users/me')).toHaveLength(1));
    expect(called('PATCH /users/me')[0].body).toEqual({ name: 'Camila Souza', emailReminders: true, phone: '(62) 99999-0000' });
  });

  it('psicólogo salva preferências; o valor vai em centavos', async () => {
    api({
      'GET /users/me/account': psychologist, 'GET /users/me/record-requests': [],
      'PATCH /users/me': () => psychologist,
    });
    renderWithProviders(<Account />);
    await userEvent.type(await screen.findByLabelText('Faixa etária atendida'), 'Adultos');
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(called('PATCH /users/me')).toHaveLength(1));
    expect(called('PATCH /users/me')[0].body).toMatchObject({ ageRange: 'Adultos', sessionPriceCents: 15000, bio: null });
    expect(called('PATCH /users/me')[0].body).not.toHaveProperty('phone');
  });

  it('pede o prontuário e encerra o acompanhamento com confirmação', async () => {
    api({
      ...base,
      'POST /users/me/record-requests': { id: 'r1', dueAt: '2027-01-06T12:00:00Z' },
      'PATCH /therapeutic-bonds/psychologists/psy1/end': {},
    });
    renderWithProviders(<Account />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pedir prontuário' }));
    await waitFor(() => expect(called('POST /users/me/record-requests')[0].body).toEqual({ psychologistId: 'psy1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Encerrar' }));
    expect(called('PATCH /therapeutic-bonds/psychologists/psy1/end')).toHaveLength(0);
    await userEvent.click(await screen.findByRole('button', { name: 'Encerrar acompanhamento' }));
    await waitFor(() => expect(called('PATCH /therapeutic-bonds/psychologists/psy1/end')).toHaveLength(1));
  });

  it('excluir a conta pede a senha e encerra a sessão', async () => {
    signedAs('patient');
    api({ ...base, 'DELETE /users/me': () => new Response(null, { status: 204 }), 'POST /auth/logout': () => new Response(null, { status: 204 }) });
    renderWithProviders(<Account />);
    await userEvent.click(await screen.findByRole('button', { name: 'Excluir conta' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = within(dialog).getByRole('button', { name: 'Excluir minha conta' });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('Confirme sua senha'), 'senha1234');
    await userEvent.click(confirm);
    await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(false));
    expect(called('DELETE /users/me')[0].body).toEqual({ password: 'senha1234' });
  });
});

describe('aceite de termos (RF-021)', () => {
  it('bloqueia o uso até aceitar a versão nova', async () => {
    let pending = ['TERMOS_DE_USO'];
    api({
      'GET /users/me/account': () => ({ ...patient, pendingDocuments: pending }),
      'POST /users/me/consents': () => { pending = []; return {}; },
    });
    renderWithProviders(<ConsentGate />);
    const button = await screen.findByRole('button', { name: 'Aceitar e continuar' });
    expect(button).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox', { name: /li e aceito/i }));
    await userEvent.click(button);
    await waitFor(() => expect(screen.queryByText('Termos atualizados')).not.toBeInTheDocument());
  });
});

describe('histórico (RF-008)', () => {
  const row = {
    id: 'a1', status: 'REALIZADA', scheduledAt: '2026-12-01T17:00:00Z', createdAt: '2026-11-20T12:00:00Z',
    psychologist: { id: 'psy1', specialty: null, user: { id: 'u2', name: 'Dra. Ana' } },
    patient: { id: 'pat1', user: { id: 'u1', name: 'Camila' } }, availability: null,
  };

  it('filtra no servidor e volta à primeira página', async () => {
    api({ 'GET /appointments/history': { items: [row], total: 25 } });
    renderWithProviders(<History audience="patient" />);
    expect(await screen.findByText('Dra. Ana')).toBeInTheDocument();
    expect(screen.getByText('01/12/2026 às 14:00')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: '3' }));
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get('page')).toBe('3'));
    await userEvent.type(screen.getByLabelText('De'), '2026-12-01');
    await waitFor(() => expect(calls.at(-1)!.url.searchParams.get('from')).toBe('2026-12-01'));
    expect(calls.at(-1)!.url.searchParams.get('page')).toBe('1');
  });

  it('lista vazia tem mensagem própria', async () => {
    api({ 'GET /appointments/history': { items: [], total: 0 } });
    renderWithProviders(<History audience="patient" />);
    expect(await screen.findByText('Nenhuma consulta encontrada')).toBeInTheDocument();
  });
});

describe('indicadores (RF-018)', () => {
  it('sem dados não vira 0%', () => {
    expect(formatIndicator(null, '%')).toBe('Sem dados');
    expect(formatIndicator(0, '%')).toBe('0%');
    expect(formatIndicator(4.5, 'h')).toBe('4,5 h');
  });

  it('avisa das consultas sem desfecho', async () => {
    api({
      'GET /dashboard/psychologist': {
        today: 1, next7Days: 3, pending: 0, withoutOutcome: 2,
        indicators: { periodDays: 30, attendanceRate: 75, cancellationRate: null, lateCancellations: 0, averageResponseHours: 4, occupancyRate: 25 },
      },
    });
    renderWithProviders(<IndicatorsCard />);
    expect(await screen.findByText('75%')).toBeInTheDocument();
    expect(screen.getByText('Sem dados')).toBeInTheDocument();
    expect(screen.getByText(/2 consultas já passaram/)).toBeInTheDocument();
  });
});

describe('área da clínica (RF-023, RF-024)', () => {
  const clinic = {
    id: 't1', name: 'Clínica Teste', invites: [],
    professionals: [{ id: 'psy1', crp: '06/1', specialty: null, active: true, upcomingAppointments: 2, user: { name: 'Dra. Ana', email: 'ana@ex.com' } }],
  };

  it('convida e mostra o link quando o e-mail não saiu', async () => {
    api({ 'GET /tenants/me': clinic, 'POST /tenants/me/invites': { link: 'http://app/register#convite=abc', emailSent: false } });
    renderWithProviders(<ClinicTeam />);
    await userEvent.type(await screen.findByLabelText(/e-mail do psicólogo/i), 'novo@ex.com');
    await userEvent.click(screen.getByRole('button', { name: 'Convidar' }));
    expect(await screen.findByText('http://app/register#convite=abc')).toBeInTheDocument();
    expect(screen.getByText(/o e-mail não foi enviado/i)).toBeInTheDocument();
  });

  it('desativar chama a API com active false', async () => {
    api({ 'GET /tenants/me': clinic, 'PATCH /tenants/me/professionals/psy1': {} });
    renderWithProviders(<ClinicTeam />);
    await userEvent.click(await screen.findByRole('button', { name: 'Desativar Dra. Ana' }));
    await waitFor(() => expect(called('PATCH /tenants/me/professionals/psy1')[0].body).toEqual({ active: false }));
  });

  it('agenda consolidada', async () => {
    api({
      'GET /tenants/me/agenda': [{
        id: 'a1', scheduledAt: '2026-12-23T17:00:00Z', status: 'CONFIRMADA', availability: { modality: 'PRESENCIAL' },
        psychologist: { user: { name: 'Dra. Ana' } }, patient: { user: { name: 'Camila' } },
      }],
    });
    renderWithProviders(<ClinicAgenda />);
    expect(await screen.findByText('23/12 14:00')).toBeInTheDocument();
    expect(screen.getByText('Presencial')).toBeInTheDocument();
  });

  it('auditoria traduz a ação e exporta com os mesmos filtros', async () => {
    api({
      'GET /audit': { items: [{ id: 'l1', action: 'LOGIN_FALHA', entity: 'User', createdAt: '2026-12-22T12:00:00Z', user: null }], total: 1, pageSize: 20 },
      'GET /audit/export': 'data;usuario',
    });
    const createObjectURL = vi.fn(() => 'blob:x');
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    renderWithProviders(<ClinicAudit />);
    expect(await screen.findByText('Senha errada')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('De'), '2026-12-01');
    await userEvent.click(screen.getByRole('button', { name: 'Exportar CSV' }));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalled());
    expect(called('GET /audit/export')[0].url.searchParams.get('from')).toBe('2026-12-01');
  });
});

describe('rotas protegidas', () => {
  it.each([['/clinic/team'], ['/patient/account'], ['/psychologist/history']])('%s sem login abre o login', async (route) => {
    renderWithProviders(<AppRoutes />, { route });
    expect(await screen.findByText('Acesse sua conta para continuar.')).toBeInTheDocument();
  });

  it('clínica que tenta abrir a área do paciente volta para a equipe', async () => {
    signedAs('clinic');
    api({
      'GET /users/me/account': { ...patient, patientProfile: null },
      'GET /tenants/me': { id: 't1', name: 'Clínica Teste', professionals: [], invites: [] },
    });
    renderWithProviders(<AppRoutes />, { route: '/patient/dashboard' });
    expect(await screen.findByText('Clínica Teste')).toBeInTheDocument();
    expect(screen.queryByLabelText(/notificações/i)).not.toBeInTheDocument();
  });

  it.each([['/terms', 'Termos de Uso'], ['/privacy', 'Política de Privacidade']])('%s é pública', async (route, title) => {
    renderWithProviders(<AppRoutes />, { route });
    expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument();
  });
});

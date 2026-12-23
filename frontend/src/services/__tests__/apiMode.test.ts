import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Todos os services deste arquivo rodam em modo API (VITE_USE_MOCKS=false).
vi.mock('../../config/runtime', () => ({
  USE_MOCKS: false,
  API_URL: 'http://api.test/api',
  TENANT_ID: undefined,
}));

import { saveSession, tokenStorage } from '../apiClient';
import {
  cancelAppointment,
  createAppointmentRequest,
  listAppointments,
  registerOutcome,
  rejectAppointment,
  rescheduleAppointment,
} from '../appointmentService';
import { addSlot, listSlots, removeSlot, updateSlot } from '../availabilityService';
import { listNotifications, markRead } from '../notificationService';
import { listContacts, listInbox, sendMessage } from '../messageService';
import { searchPsychologists } from '../psychologistService';
import { login, logout, register } from '../authService';

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function respond(body: unknown, status = 200) {
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
  );
}

function lastCall() {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  const u = new URL(String(url));
  return {
    path: u.pathname,
    search: u.searchParams,
    method: init?.method ?? 'GET',
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
}

const apiAppointment = {
  id: 'a1',
  tenantId: 't1',
  patientId: 'pat1',
  psychologistId: 'psy1',
  availabilityId: 'av1',
  status: 'PENDENTE',
  scheduledAt: '2026-12-15T17:00:00.000Z',
  createdAt: '2026-12-10T12:00:00.000Z',
  psychologist: { id: 'psy1', specialty: 'Ansiedade', user: { id: 'u_psy', name: 'Dra. Ana Costa' } },
  patient: { id: 'pat1', user: { id: 'u_pat', name: 'Camila Souza' } },
  availability: { id: 'av1', date: '2026-12-15T00:00:00.000Z', time: '14:00', modality: 'ONLINE' },
};

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  saveSession({ accessToken: 'tok', tenantId: 't1' });
});

afterEach(() => vi.unstubAllGlobals());

describe('consultas em modo API', () => {
  it('"Minhas consultas" chama /appointments/me e passa pelo mapper', async () => {
    respond([apiAppointment]);
    const list = await listAppointments();
    expect(lastCall().path).toBe('/api/appointments/me');
    expect(list[0]).toMatchObject({ id: 'a1', date: '2026-12-15', time: '14:00', psychologistName: 'Dra. Ana Costa' });
  });

  it('solicitação envia só horário e psicólogo (paciente vem do token)', async () => {
    respond(apiAppointment, 201);
    await createAppointmentRequest({
      psychologist: { id: 'psy1', name: 'Dra. Ana', avatar: '', specialty: 'Ansiedade', modality: 'online' },
      slot: { id: 'av1', date: '2026-12-15', weekday: 'Ter', time: '14:00' },
    });
    expect(lastCall()).toMatchObject({
      path: '/api/appointments',
      method: 'POST',
      body: { psychologistId: 'psy1', availabilityId: 'av1' },
    });
  });

  it('cancelar e recusar enviam o motivo', async () => {
    respond({ ...apiAppointment, status: 'CANCELADA' });
    const c = await cancelAppointment('a1', 'Imprevisto');
    expect(lastCall()).toMatchObject({ path: '/api/appointments/a1/cancel', method: 'PATCH', body: { reason: 'Imprevisto' } });
    expect(c.status).toBe('CANCELADA');

    respond({ ...apiAppointment, status: 'RECUSADA' });
    await rejectAppointment('a1');
    expect(lastCall()).toMatchObject({ path: '/api/appointments/a1/reject', body: undefined });
  });

  it('desfecho usa /complete e /no-show', async () => {
    respond({ ...apiAppointment, status: 'REALIZADA' });
    await registerOutcome('a1', 'REALIZADA');
    expect(lastCall().path).toBe('/api/appointments/a1/complete');

    respond({ ...apiAppointment, status: 'NAO_COMPARECEU' });
    await registerOutcome('a1', 'NAO_COMPARECEU');
    expect(lastCall().path).toBe('/api/appointments/a1/no-show');
  });

  it('reagendamento posta o novo horário', async () => {
    respond({ ...apiAppointment, id: 'a2', originAppointmentId: 'a1' }, 201);
    const created = await rescheduleAppointment({
      appointmentId: 'a1',
      slot: { id: 'av9', date: '2026-12-18', weekday: 'Sex', time: '10:00' },
    });
    expect(lastCall()).toMatchObject({ path: '/api/appointments/a1/reschedule', method: 'POST', body: { availabilityId: 'av9' } });
    expect(created.originAppointmentId).toBe('a1');
  });
});

describe('disponibilidade em modo API', () => {
  it('lista os próprios horários em GET /scheduling/me', async () => {
    respond([{ id: 'av1', date: '2026-12-15T00:00:00.000Z', time: '14:00', modality: 'ONLINE', isBooked: false, appointments: [] }]);
    const slots = await listSlots();
    expect(lastCall().path).toBe('/api/scheduling/me');
    expect(slots[0]).toMatchObject({ id: 'av1', date: '2026-12-15', weekday: 'Ter', booked: false });
  });

  it('cria, edita e remove com a modalidade no formato da API', async () => {
    respond({ id: 'av2', date: '2026-12-20T00:00:00.000Z', time: '09:00', modality: 'PRESENCIAL', isBooked: false }, 201);
    await addSlot({ date: '2026-12-20', time: '09:00', modality: 'presencial' });
    expect(lastCall()).toMatchObject({
      path: '/api/scheduling',
      method: 'POST',
      body: { date: '2026-12-20', time: '09:00', modality: 'PRESENCIAL' },
    });

    respond({ id: 'av2', date: '2026-12-20T00:00:00.000Z', time: '10:00', modality: 'HIBRIDO', isBooked: false });
    await updateSlot('av2', { date: '2026-12-20', time: '10:00', modality: 'hibrido' });
    expect(lastCall()).toMatchObject({ path: '/api/scheduling/av2', method: 'PATCH', body: { modality: 'HIBRIDO' } });

    respond({ id: 'av2' });
    await removeSlot('av2');
    expect(lastCall()).toMatchObject({ path: '/api/scheduling/av2', method: 'DELETE' });
  });
});

describe('notificações e mensagens em modo API', () => {
  it('notificações passam pelo mapper type → kind', async () => {
    respond([{ id: 'n1', type: 'APPOINTMENT_REQUEST', title: 'Nova', message: 'm', read: false, createdAt: '2026-12-10T12:00:00.000Z' }]);
    const list = await listNotifications('psychologist');
    expect(list[0]).toMatchObject({ kind: 'request', audience: 'psychologist' });

    respond({ id: 'n1', read: true });
    await markRead('n1');
    expect(lastCall()).toMatchObject({ path: '/api/notifications/n1/read', method: 'PATCH' });
  });

  it('caixa de entrada, contatos e envio', async () => {
    respond([
      {
        id: 'm1', tenantId: 't1', senderId: 'u_pat', recipientId: 'u_psy', subject: 'Oi', body: 'b', read: false,
        createdAt: '2026-12-10T12:00:00.000Z', sender: { id: 'u_pat', name: 'Camila', role: 'PATIENT' },
      },
    ]);
    const inbox = await listInbox('psychologist');
    expect(lastCall().path).toBe('/api/messages');
    expect(inbox[0]).toMatchObject({ counterpartName: 'Camila', direction: 'in' });

    respond([{ id: 'u_pat', name: 'Camila', role: 'PATIENT' }]);
    await listContacts('psychologist');
    expect(lastCall().path).toBe('/api/messages/contacts');

    respond({
      id: 'm2', tenantId: 't1', senderId: 'u_psy', recipientId: 'u_pat', subject: null, body: 'Olá', read: false,
      createdAt: '2026-12-10T12:00:00.000Z', recipient: { id: 'u_pat', name: 'Camila', role: 'PATIENT' },
    }, 201);
    const sent = await sendMessage({ recipientId: 'u_pat', body: 'Olá' }, 'psychologist');
    expect(lastCall()).toMatchObject({ path: '/api/messages', method: 'POST', body: { recipientId: 'u_pat', body: 'Olá' } });
    expect(sent).toMatchObject({ direction: 'out', counterpartName: 'Camila' });
  });
});

describe('busca em modo API (RF-006 / RF-010)', () => {
  it('envia só filtros permitidos e lê o envelope paginado', async () => {
    respond({ items: [], page: 2, pageSize: 12, total: 13 });
    const res = await searchPsychologists(
      { specialty: 'Ansiedade', modality: 'online', location: 'São Paulo - SP', weekday: 'Seg', maxPrice: 150, city: ' Anápolis ', state: 'GO' },
      2
    );
    const { path, search } = lastCall();
    expect(path).toBe('/api/psychologists');
    expect(Object.fromEntries(search)).toEqual({
      specialty: 'Ansiedade',
      modality: 'online',
      weekday: 'Seg',
      city: 'Anápolis',
      state: 'GO',
      maxPrice: '150',
      page: '2',
      pageSize: '12',
    });
    expect(res).toEqual({ items: [], page: 2, pageSize: 12, total: 13 });
  });
});

describe('cadastro em modo API', () => {
  it('não envia campos vazios nem confirmação de senha; senha vai como digitada', async () => {
    respond({ id: 'u1', name: 'Nova', email: 'nova@ex.com', role: 'PATIENT', tenantId: 't_demo' }, 201);
    await register({
      name: '  Nova Paciente ',
      email: 'nova@ex.com',
      password: ' senha1234',
      role: 'PATIENT',
      acceptTerms: true,
      birthDate: '1990-05-10',
      phone: '',
    });
    expect(lastCall()).toMatchObject({ path: '/api/auth/register', method: 'POST' });
    expect(lastCall().body).toEqual({
      name: 'Nova Paciente',
      email: 'nova@ex.com',
      password: ' senha1234',
      role: 'PATIENT',
      acceptTerms: true,
      birthDate: '1990-05-10',
    });
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBeUndefined();
  });
});

describe('sessão em modo API (etapa 3)', () => {
  it('login guarda só o access token; o refresh fica no cookie da API', async () => {
    respond({
      user: { id: 'u1', name: 'Camila', email: 'c@ex.com', role: 'PATIENT', tenantId: 't1' },
      accessToken: 'access-novo',
    });
    await login({ email: 'c@ex.com', password: 'senha1234' });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe('include');
    expect(tokenStorage.get()).toBe('access-novo');
    expect(localStorage.getItem('psiapp-refresh')).toBeNull();
  });

  it('logout limpa a sessão local e chama POST /auth/logout com o cookie', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await logout();
    expect(tokenStorage.get()).toBeUndefined();
    expect(lastCall()).toMatchObject({ path: '/api/auth/logout', method: 'POST' });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.credentials).toBe('include');
    expect((init?.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it('logout sem conexão com a API ainda sai localmente', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(logout()).resolves.toBeUndefined();
    expect(tokenStorage.get()).toBeUndefined();
  });
});

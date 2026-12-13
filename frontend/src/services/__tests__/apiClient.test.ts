import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  refreshStorage,
  saveSession,
  setSessionExpiredHandler,
  tenantStorage,
  tokenStorage,
} from '../apiClient';
import { ApiError } from '../http';

/**
 * Renovação automática do token (RF-002, etapa 2) e leitura do formato único
 * de erro (doc 22.3). O fetch é simulado; nada sai da máquina.
 */

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function calledPaths() {
  return fetchMock.mock.calls.map(([url]) => new URL(String(url)).pathname);
}

function authHeader(callIndex: number) {
  return (fetchMock.mock.calls[callIndex][1]?.headers as Record<string, string>).Authorization;
}

beforeEach(() => {
  localStorage.clear();
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  saveSession({ accessToken: 'access-1', refreshToken: 'refresh-1', tenantId: 't1' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  setSessionExpiredHandler(null);
});

describe('apiClient: envio', () => {
  it('manda o access token e o tenant', async () => {
    fetchMock.mockResolvedValueOnce(json(200, [{ id: 'a1' }]));
    await apiRequest('/appointments/me');
    const headers = fetchMock.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-1');
    expect(headers['x-tenant-id']).toBe('t1');
  });

  it('não envia parâmetros vazios na query', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}));
    await apiRequest('/psychologists', { query: { specialty: 'Ansiedade', weekday: '', page: 1, x: undefined } });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.search).toBe('?specialty=Ansiedade&page=1');
  });
});

describe('apiClient: renovação automática ao receber 401', () => {
  it('renova o token em /auth/refresh e repete a requisição uma vez', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'Token inválido ou expirado.' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'access-2', refreshToken: 'refresh-2' }))
      .mockResolvedValueOnce(json(200, [{ id: 'a1' }]));

    const data = await apiRequest<Array<{ id: string }>>('/appointments/me');

    expect(data).toEqual([{ id: 'a1' }]);
    expect(calledPaths()).toEqual(['/api/appointments/me', '/api/auth/refresh', '/api/appointments/me']);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toEqual({ refreshToken: 'refresh-1' });
    expect(authHeader(2)).toBe('Bearer access-2');
    expect(tokenStorage.get()).toBe('access-2');
    expect(refreshStorage.get()).toBe('refresh-2');
  });

  it('requisições simultâneas com 401 compartilham UMA renovação', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path === '/api/auth/refresh') {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { accessToken: 'access-2', refreshToken: 'refresh-2' });
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      return auth === 'Bearer access-2' ? json(200, { ok: path }) : json(401, { message: 'expirado' });
    });

    const results = await Promise.all([
      apiRequest('/appointments/me'),
      apiRequest('/notifications/me'),
      apiRequest('/messages'),
    ]);

    expect(refreshCalls).toBe(1);
    expect(results).toEqual([
      { ok: '/api/appointments/me' },
      { ok: '/api/notifications/me' },
      { ok: '/api/messages' },
    ]);
  });

  it('refresh recusado: limpa a sessão, avisa o authStore e lança SESSAO_EXPIRADA', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'Token inválido ou expirado.' }))
      .mockResolvedValueOnce(json(401, { message: 'Refresh token inválido ou expirado.' }));

    const err = await apiRequest('/appointments/me').catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: 'SESSAO_EXPIRADA' });
    expect(onExpired).toHaveBeenCalledTimes(1);
    expect(tokenStorage.get()).toBeUndefined();
    expect(refreshStorage.get()).toBeUndefined();
    expect(tenantStorage.get()).toBeUndefined();
  });

  it('sem refresh token guardado (sessão antiga): encerra a sessão sem chamar /auth/refresh', async () => {
    refreshStorage.clear();
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    fetchMock.mockResolvedValueOnce(json(401, { message: 'expirado' }));

    await expect(apiRequest('/appointments/me')).rejects.toMatchObject({ code: 'SESSAO_EXPIRADA' });
    expect(calledPaths()).toEqual(['/api/appointments/me']);
    expect(onExpired).toHaveBeenCalled();
  });

  it('rota pública (login) com 401 não tenta renovar', async () => {
    fetchMock.mockResolvedValueOnce(
      json(401, { statusCode: 401, error: 'Unauthorized', code: 'CREDENCIAIS_INVALIDAS', message: 'Credenciais inválidas.' })
    );
    await expect(
      apiRequest('/auth/login', { method: 'POST', body: {}, auth: false })
    ).rejects.toMatchObject({ message: 'Credenciais inválidas.', code: 'CREDENCIAIS_INVALIDAS' });
    expect(calledPaths()).toEqual(['/api/auth/login']);
    expect(tokenStorage.get()).toBe('access-1'); // sessão intacta
  });
});

describe('apiClient: formato único de erro', () => {
  it('lê message, code, details e requestId', async () => {
    fetchMock.mockResolvedValueOnce(
      json(409, {
        statusCode: 409,
        error: 'Conflict',
        code: 'HORARIO_INDISPONIVEL',
        message: 'O horário selecionado não está mais disponível.',
        requestId: 'req-1',
        timestamp: '2026-12-13T12:00:00.000Z',
      })
    );
    const err = (await apiRequest('/appointments', { method: 'POST', body: {} }).catch((e) => e)) as ApiError;
    expect(err.message).toBe('O horário selecionado não está mais disponível.');
    expect(err).toMatchObject({ status: 409, code: 'HORARIO_INDISPONIVEL', requestId: 'req-1' });
  });

  it('expõe os erros de validação por campo', async () => {
    fetchMock.mockResolvedValueOnce(
      json(400, {
        statusCode: 400,
        code: 'VALIDACAO',
        message: 'Erro de validação.',
        details: { formErrors: [], fieldErrors: { crp: ['CRP inválido'], email: ['E-mail inválido'] } },
      })
    );
    const err = (await apiRequest('/auth/register', { method: 'POST', body: {}, auth: false }).catch((e) => e)) as ApiError;
    expect(err.fieldErrors).toEqual({ crp: 'CRP inválido', email: 'E-mail inválido' });
  });

  it('API antiga (texto em `error`) continua legível', async () => {
    fetchMock.mockResolvedValueOnce(json(422, { error: 'Esta consulta não pode ser cancelada.' }));
    await expect(apiRequest('/appointments/a1/cancel', { method: 'PATCH' })).rejects.toThrow(
      'Esta consulta não pode ser cancelada.'
    );
  });

  it('backend fora do ar → SEM_CONEXAO com mensagem clara', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(apiRequest('/appointments/me')).rejects.toMatchObject({ status: 0, code: 'SEM_CONEXAO' });
  });
});

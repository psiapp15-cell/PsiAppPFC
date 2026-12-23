import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  CONCURRENT_REFRESH_RETRY_MS,
  clearSession,
  saveSession,
  setSessionExpiredHandler,
  tenantStorage,
  tokenStorage,
} from '../apiClient';
import { ApiError } from '../http';

/**
 * Renovação automática do token (RF-002; etapa 3: refresh em cookie httpOnly) e
 * leitura do formato único de erro (doc 22.3). O fetch é simulado.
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
  saveSession({ accessToken: 'access-1', tenantId: 't1' });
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

  it('toda requisição vai com credentials: include (cookie de sessão)', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}));
    await apiRequest('/auth/login', { method: 'POST', body: {}, auth: false });
    fetchMock.mockResolvedValueOnce(json(200, {}));
    await apiRequest('/appointments/me');
    expect(fetchMock.mock.calls.map(([, init]) => init?.credentials)).toEqual(['include', 'include']);
  });

  it('não envia parâmetros vazios na query', async () => {
    fetchMock.mockResolvedValueOnce(json(200, {}));
    await apiRequest('/psychologists', { query: { specialty: 'Ansiedade', weekday: '', page: 1, x: undefined } });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.search).toBe('?specialty=Ansiedade&page=1');
  });
});

describe('apiClient: renovação automática ao receber 401', () => {
  it('renova em /auth/refresh (cookie, sem corpo) e repete a requisição uma vez', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'Token inválido ou expirado.' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'access-2' }))
      .mockResolvedValueOnce(json(200, [{ id: 'a1' }]));

    const data = await apiRequest<Array<{ id: string }>>('/appointments/me');

    expect(data).toEqual([{ id: 'a1' }]);
    expect(calledPaths()).toEqual(['/api/appointments/me', '/api/auth/refresh', '/api/appointments/me']);
    const refreshInit = fetchMock.mock.calls[1][1];
    expect(refreshInit?.method).toBe('POST');
    expect(refreshInit?.credentials).toBe('include');
    expect(refreshInit?.body).toBeUndefined();
    expect(authHeader(2)).toBe('Bearer access-2');
    expect(tokenStorage.get()).toBe('access-2');
  });

  it('409 na renovação (outra aba renovou junto): espera e tenta de novo uma vez', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'expirado' }))
      .mockResolvedValueOnce(json(409, { code: 'REFRESH_CONCORRENTE', message: 'renovada por outra aba' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'access-3' }))
      .mockResolvedValueOnce(json(200, { ok: true }));

    const started = Date.now();
    const data = await apiRequest('/notifications/me');

    expect(data).toEqual({ ok: true });
    expect(Date.now() - started).toBeGreaterThanOrEqual(CONCURRENT_REFRESH_RETRY_MS - 20);
    expect(calledPaths()).toEqual([
      '/api/notifications/me',
      '/api/auth/refresh',
      '/api/auth/refresh',
      '/api/notifications/me',
    ]);
    expect(tokenStorage.get()).toBe('access-3');
  });

  it('409 duas vezes seguidas: desiste e encerra a sessão', async () => {
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'expirado' }))
      .mockResolvedValueOnce(json(409, { code: 'REFRESH_CONCORRENTE' }))
      .mockResolvedValueOnce(json(409, { code: 'REFRESH_CONCORRENTE' }));
    await expect(apiRequest('/notifications/me')).rejects.toMatchObject({ code: 'SESSAO_EXPIRADA' });
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('requisições simultâneas com 401 compartilham UMA renovação', async () => {
    let refreshCalls = 0;
    fetchMock.mockImplementation(async (input, init) => {
      const path = new URL(String(input)).pathname;
      if (path === '/api/auth/refresh') {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { accessToken: 'access-2' });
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

  it('limite de requisições na renovação (429) não encerra a sessão', async () => {
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    fetchMock.mockResolvedValueOnce(json(401, {})).mockResolvedValueOnce(json(429, {}));

    await expect(apiRequest('/appointments/me')).rejects.toMatchObject({ code: 'SEM_CONEXAO' });
    expect(expired).not.toHaveBeenCalled();
    expect(tokenStorage.get()).toBe('access-1');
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
    expect(tenantStorage.get()).toBeUndefined();
  });

  it('aba recém-aberta (sem token em memória): 401 renova pelo cookie e repete', async () => {
    clearSession();
    fetchMock
      .mockResolvedValueOnce(json(401, { message: 'Token de autenticação ausente ou inválido.' }))
      .mockResolvedValueOnce(json(200, { accessToken: 'access-da-aba' }))
      .mockResolvedValueOnce(json(200, []));
    await expect(apiRequest('/appointments/me')).resolves.toEqual([]);
    expect(calledPaths()).toEqual(['/api/appointments/me', '/api/auth/refresh', '/api/appointments/me']);
    expect(tokenStorage.get()).toBe('access-da-aba');
  });

  it('sem token e sem cookie válido: encerra a sessão local', async () => {
    clearSession();
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(401, { code: 'TOKEN_INVALIDO' }));
    await expect(apiRequest('/appointments/me')).rejects.toMatchObject({ status: 401, code: 'SESSAO_EXPIRADA' });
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

describe('apiClient: refresh fora do localStorage (etapa 3)', () => {
  it('saveSession e clearSession apagam o refresh antigo da etapa 2', () => {
    localStorage.setItem('psiapp-refresh', 'refresh-jwt-antigo');
    saveSession({ accessToken: 'a', tenantId: 't1' });
    expect(localStorage.getItem('psiapp-refresh')).toBeNull();

    localStorage.setItem('psiapp-refresh', 'refresh-jwt-antigo');
    clearSession();
    expect(localStorage.getItem('psiapp-refresh')).toBeNull();
  });

  it('nenhum token (access ou refresh) vai para o localStorage (etapa 5)', async () => {
    fetchMock
      .mockResolvedValueOnce(json(401, {}))
      .mockResolvedValueOnce(json(200, { accessToken: 'access-2', refreshToken: 'nao-deveria-vir' }))
      .mockResolvedValueOnce(json(200, {}));
    await apiRequest('/appointments/me');
    const values = Array.from({ length: localStorage.length }, (_, i) =>
      localStorage.getItem(localStorage.key(i) as string)
    );
    expect(values.join(' ')).not.toContain('access-2');
    expect(values.join(' ')).not.toContain('nao-deveria-vir');
    expect(tokenStorage.get()).toBe('access-2');
  });

  it('apaga o access token que a etapa 3 deixava no localStorage', async () => {
    localStorage.setItem('psiapp-token', 'access-antigo');
    clearSession();
    expect(localStorage.getItem('psiapp-token')).toBeNull();
  });
});

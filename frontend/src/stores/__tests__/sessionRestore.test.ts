import { describe, it, expect, vi, beforeEach } from 'vitest';

// Modo API: o access token só existe em memória (etapa 5).
vi.mock('../../config/runtime', () => ({
  USE_MOCKS: false,
  API_URL: 'http://api.test/api',
  TENANT_ID: undefined,
}));

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('restauração da sessão ao recarregar (modo API)', () => {
  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    localStorage.clear();
    localStorage.setItem(
      'psiapp-auth',
      JSON.stringify({
        state: { user: { id: 'u1', name: 'Camila', email: 'c@x.com', role: 'patient' }, isAuthenticated: true },
        version: 0,
      })
    );
  });

  it('cookie válido: renova e guarda o token só na memória', async () => {
    fetchMock.mockResolvedValueOnce(json(200, { accessToken: 'novo' }));
    const { restoreSession, useAuthStore } = await import('../authStore');
    const { tokenStorage } = await import('../../services/apiClient');
    await restoreSession();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(tokenStorage.get()).toBe('novo');
    expect(JSON.stringify({ ...localStorage })).not.toContain('novo');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://api.test/api/auth/refresh');
    expect(init?.credentials).toBe('include');
  });

  it('cookie inválido: volta ao login', async () => {
    fetchMock.mockResolvedValueOnce(json(401, { code: 'TOKEN_INVALIDO' }));
    const { restoreSession, useAuthStore } = await import('../authStore');
    await restoreSession();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
  });

  it('sem conexão: mantém a tela (a próxima chamada tenta de novo)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const { restoreSession, useAuthStore } = await import('../authStore');
    await restoreSession();
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });
});

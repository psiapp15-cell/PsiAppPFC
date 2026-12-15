import { describe, it, expect, vi } from 'vitest';

// Deploy no Render (etapa 6): a API entrega o site, então VITE_API_URL=/api.
vi.mock('../../config/runtime', () => ({ USE_MOCKS: false, API_URL: '/api', TENANT_ID: undefined }));

import { apiRequest, refreshAccessToken } from '../apiClient';

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
vi.stubGlobal('fetch', fetchMock);
const ok = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });

describe('apiClient com API no mesmo domínio (/api)', () => {
  it('monta a URL a partir da origem do site', async () => {
    fetchMock.mockResolvedValueOnce(ok([]));
    await apiRequest('/appointments/me', { query: { page: 2 } });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${window.location.origin}/api/appointments/me?page=2`);
  });

  it('renovação também usa a origem do site (cookie SameSite=Strict vai junto)', async () => {
    fetchMock.mockResolvedValueOnce(ok({ accessToken: 'a' }));
    await refreshAccessToken();
    const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
    expect(String(url)).toBe(`${window.location.origin}/api/auth/refresh`);
    expect(init?.credentials).toBe('include');
  });
});

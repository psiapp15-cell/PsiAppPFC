import { API_URL } from '../config/runtime';
import { ApiError } from './http';

/**
 * Cliente HTTP da API (fetch).
 *
 * Sessão (RF-002, etapa 2):
 * - guarda o access token e o refresh token no localStorage;
 * - ao receber 401 numa rota autenticada, renova a sessão em POST /auth/refresh
 *   e repete a requisição UMA vez;
 * - várias requisições que recebem 401 ao mesmo tempo compartilham a mesma
 *   renovação (uma única chamada a /auth/refresh);
 * - se a renovação falhar (refresh expirado ou inválido), limpa a sessão e avisa
 *   o authStore (`setSessionExpiredHandler`), que manda o usuário para o login.
 *
 * Próximo passo previsto na doc: refresh em cookie httpOnly com rotação e hash
 * no banco (tabela de sessões). Ver docs/proximos-passos.md.
 */

const TOKEN_KEY = 'psiapp-token';
const REFRESH_KEY = 'psiapp-refresh';
const TENANT_KEY = 'psiapp-tenant';

function storageFor(key: string) {
  return {
    get: () => localStorage.getItem(key) ?? undefined,
    set: (value: string) => localStorage.setItem(key, value),
    clear: () => localStorage.removeItem(key),
  };
}

export const tokenStorage = storageFor(TOKEN_KEY);
export const refreshStorage = storageFor(REFRESH_KEY);
export const tenantStorage = storageFor(TENANT_KEY);

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  tenantId?: string;
}

export function saveSession(tokens: SessionTokens): void {
  tokenStorage.set(tokens.accessToken);
  refreshStorage.set(tokens.refreshToken);
  if (tokens.tenantId) tenantStorage.set(tokens.tenantId);
}

export function clearSession(): void {
  tokenStorage.clear();
  refreshStorage.clear();
  tenantStorage.clear();
}

let sessionExpiredHandler: (() => void) | null = null;

/** Registrado pelo authStore: chamado quando a sessão não pode mais ser renovada. */
export function setSessionExpiredHandler(handler: (() => void) | null): void {
  sessionExpiredHandler = handler;
}

function expireSession(): void {
  clearSession();
  sessionExpiredHandler?.();
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** false em rotas públicas (login, cadastro): não envia token nem tenta renovar. */
  auth?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = new URL(`${API_URL}${path}`);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== '') url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

const CONNECTION_ERROR =
  'Não foi possível conectar à API. Verifique se o backend está rodando e o endereço em VITE_API_URL.';

async function send(path: string, options: RequestOptions): Promise<Response> {
  const { method = 'GET', body, query, auth = true } = options;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = tokenStorage.get();
    if (token) headers.Authorization = `Bearer ${token}`;
  }
  const tenant = tenantStorage.get();
  if (tenant) headers['x-tenant-id'] = tenant;

  try {
    return await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(CONNECTION_ERROR, { status: 0, code: 'SEM_CONEXAO' });
  }
}

type RefreshOutcome = 'ok' | 'invalid' | 'network';

let refreshing: Promise<RefreshOutcome> | null = null;

async function doRefresh(): Promise<RefreshOutcome> {
  const refreshToken = refreshStorage.get();
  if (!refreshToken) return 'invalid';
  let res: Response;
  try {
    res = await fetch(buildUrl('/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
  } catch {
    return 'network';
  }
  if (!res.ok) return 'invalid';
  const data = (await res.json().catch(() => null)) as Partial<SessionTokens> | null;
  if (!data?.accessToken || !data.refreshToken) return 'invalid';
  tokenStorage.set(data.accessToken);
  refreshStorage.set(data.refreshToken);
  return 'ok';
}

/** Renova o access token. Chamadas simultâneas reaproveitam a mesma renovação. */
export function refreshAccessToken(): Promise<RefreshOutcome> {
  if (!refreshing) {
    refreshing = doRefresh().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function toApiError(res: Response, path: string): Promise<ApiError> {
  const data = (await res.json().catch(() => ({}))) as {
    message?: string;
    error?: string;
    code?: string;
    details?: unknown;
    requestId?: string;
  };
  // Formato da etapa 2: texto em `message`. Mantém `error` como reserva (API antiga).
  const message = data.message ?? data.error ?? `Erro ${res.status} ao chamar ${path}.`;
  return new ApiError(message, {
    status: res.status,
    code: data.code,
    details: data.details,
    requestId: data.requestId ?? res.headers.get('x-request-id') ?? undefined,
  });
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const auth = options.auth ?? true;
  const tokenUsed = auth ? tokenStorage.get() : undefined;

  let res = await send(path, options);

  if (res.status === 401 && auth && tokenUsed) {
    // Outra requisição já renovou a sessão enquanto esta estava em andamento.
    const renewedMeanwhile = tokenStorage.get() !== undefined && tokenStorage.get() !== tokenUsed;
    const outcome: RefreshOutcome = renewedMeanwhile ? 'ok' : await refreshAccessToken();

    if (outcome === 'network') {
      throw new ApiError(CONNECTION_ERROR, { status: 0, code: 'SEM_CONEXAO' });
    }
    if (outcome === 'ok') {
      res = await send(path, options);
    }
    if (outcome === 'invalid' || res.status === 401) {
      expireSession();
      throw new ApiError('Sua sessão expirou. Entre novamente.', {
        status: 401,
        code: 'SESSAO_EXPIRADA',
      });
    }
  }

  if (!res.ok) throw await toApiError(res, path);

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

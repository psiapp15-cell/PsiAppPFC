import { API_URL } from '../config/runtime';
import { ApiError } from './http';

/**
 * Cliente HTTP da API (fetch).
 *
 * Sessão (RF-002, etapa 3; etapa 5: token só em memória):
 * - o access token (15 min) fica SÓ na memória da aba. Não vai para o
 *   localStorage, então um script injetado (XSS) não consegue copiá-lo do
 *   armazenamento. Ao recarregar a página a aba não tem token: a primeira
 *   chamada recebe 401 e renova pelo cookie, como abaixo;
 * - o refresh token fica SÓ no cookie httpOnly que a API grava (o JavaScript não
 *   consegue ler). Por isso toda requisição vai com `credentials: 'include'`;
 * - ao receber 401 numa rota autenticada, renova em POST /auth/refresh (o cookie
 *   vai sozinho) e repete a requisição UMA vez;
 * - várias requisições com 401 ao mesmo tempo compartilham a mesma renovação;
 * - 409 na renovação = outra aba renovou no mesmo instante: espera um pouco e
 *   tenta de novo (o navegador já recebeu o cookie novo);
 * - se a renovação falhar, limpa a sessão e avisa o authStore
 *   (`setSessionExpiredHandler`), que manda o usuário para o login.
 */

/** Etapa 3 guardava o access no localStorage. Removido na etapa 5; a chave é apagada. */
const LEGACY_TOKEN_KEY = 'psiapp-token';
const TENANT_KEY = 'psiapp-tenant';
/** Etapa 2 guardava o refresh no localStorage. Removido na etapa 3; a chave é apagada. */
const LEGACY_REFRESH_KEY = 'psiapp-refresh';
/** Espera antes de repetir a renovação quando outra aba renovou ao mesmo tempo. */
export const CONCURRENT_REFRESH_RETRY_MS = 300;

function storageFor(key: string) {
  return {
    get: () => localStorage.getItem(key) ?? undefined,
    set: (value: string) => localStorage.setItem(key, value),
    clear: () => localStorage.removeItem(key),
  };
}

let accessToken: string | undefined;

/** Access token em memória (mesma interface de antes, sem tocar no localStorage). */
export const tokenStorage = {
  get: () => accessToken,
  set: (value: string) => {
    accessToken = value;
  },
  clear: () => {
    accessToken = undefined;
  },
};
export const tenantStorage = storageFor(TENANT_KEY);
const legacyRefreshStorage = storageFor(LEGACY_REFRESH_KEY);
const legacyTokenStorage = storageFor(LEGACY_TOKEN_KEY);

// Versões antigas deixaram tokens no localStorage: não valem mais e não devem
// ficar expostos.
try {
  if (typeof localStorage !== 'undefined') {
    legacyRefreshStorage.clear();
    legacyTokenStorage.clear();
  }
} catch {
  // localStorage indisponível (modo privado restrito): nada a limpar.
}

export interface SessionTokens {
  accessToken: string;
  tenantId?: string;
}

export function saveSession(tokens: SessionTokens): void {
  tokenStorage.set(tokens.accessToken);
  if (tokens.tenantId) tenantStorage.set(tokens.tenantId);
  legacyRefreshStorage.clear();
  legacyTokenStorage.clear();
}

/** Limpa a sessão local. O cookie httpOnly só a API apaga (POST /auth/logout). */
export function clearSession(): void {
  tokenStorage.clear();
  tenantStorage.clear();
  legacyRefreshStorage.clear();
  legacyTokenStorage.clear();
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
  /** true devolve o texto da resposta sem interpretar como JSON (ex.: CSV). */
  raw?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  // API_URL pode ser absoluta (dev: http://localhost:3333/api) ou relativa
  // (deploy em um serviço só: /api, mesmo domínio do site).
  const url = new URL(`${API_URL}${path}`, window.location.origin);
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
      // Envia e aceita o cookie de sessão (a API responde com CORS + credenciais).
      credentials: 'include',
    });
  } catch {
    throw new ApiError(CONNECTION_ERROR, { status: 0, code: 'SEM_CONEXAO' });
  }
}

type RefreshOutcome = 'ok' | 'invalid' | 'network';

let refreshing: Promise<RefreshOutcome> | null = null;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** POST /auth/refresh sem corpo: o refresh vai no cookie httpOnly. null = sem conexão. */
async function postRefresh(): Promise<Response | null> {
  try {
    return await fetch(buildUrl('/auth/refresh'), { method: 'POST', credentials: 'include' });
  } catch {
    return null;
  }
}

async function doRefresh(): Promise<RefreshOutcome> {
  let res = await postRefresh();
  if (res?.status === 409) {
    // REFRESH_CONCORRENTE: outra aba renovou com o mesmo cookie no mesmo instante.
    await wait(CONCURRENT_REFRESH_RETRY_MS);
    res = await postRefresh();
  }
  // 429 e 5xx são passageiros: não encerram a sessão de quem está usando.
  if (!res || res.status === 429 || res.status >= 500) return 'network';
  if (!res.ok) return 'invalid';
  const data = (await res.json().catch(() => null)) as { accessToken?: string } | null;
  if (!data?.accessToken) return 'invalid';
  tokenStorage.set(data.accessToken);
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

  // Sem token (aba recém-aberta) também tenta renovar: o token só vive na memória.
  if (res.status === 401 && auth) {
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
  if (options.raw) return text as T;
  return (text ? JSON.parse(text) : undefined) as T;
}

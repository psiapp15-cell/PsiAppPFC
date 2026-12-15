const useMocksEnv = import.meta.env.VITE_USE_MOCKS;

export const USE_MOCKS = useMocksEnv === undefined ? true : useMocksEnv !== 'false';

/** Absoluta em desenvolvimento; `/api` no deploy em que a API entrega o site (mesmo domínio). */
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3333/api';

/**
 * Tenant enviado no cadastro. Opcional: sem ele, a API usa o tenant público
 * (PUBLIC_TENANT_SLUG no backend, padrão "demo").
 */
export const TENANT_ID: string | undefined = import.meta.env.VITE_TENANT_ID || undefined;

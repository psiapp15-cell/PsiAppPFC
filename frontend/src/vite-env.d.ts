/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 'false' liga a API real; ausente ou qualquer outro valor usa os mocks. */
  readonly VITE_USE_MOCKS?: string;
  /** Base da API, ex.: http://localhost:3333/api */
  readonly VITE_API_URL?: string;
  /** Opcional: tenant do cadastro (sem ele, a API usa o tenant público). */
  readonly VITE_TENANT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

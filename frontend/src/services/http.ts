/**
 * Erro padronizado dos services. Em modo API, carrega os campos do formato
 * único de erro do backend (doc, seção 22.3): status HTTP, `code` estável,
 * `details` (ex.: erros de validação por campo) e `requestId`.
 */
export interface ApiErrorInfo {
  status?: number;
  code?: string;
  details?: unknown;
  requestId?: string;
}

export class ApiError extends Error {
  readonly status?: number;
  readonly code?: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(message: string, info: ApiErrorInfo = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = info.status;
    this.code = info.code;
    this.details = info.details;
    this.requestId = info.requestId;
  }

  /** Erros por campo devolvidos pelo Zod no backend (`details.fieldErrors`). */
  get fieldErrors(): Record<string, string> {
    const raw = (this.details as { fieldErrors?: Record<string, string[] | undefined> } | undefined)
      ?.fieldErrors;
    if (!raw) return {};
    const out: Record<string, string> = {};
    for (const [field, messages] of Object.entries(raw)) {
      if (messages?.[0]) out[field] = messages[0];
    }
    return out;
  }
}

export function delay<T>(value: T, ms = 600): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

/** Mensagem legível para notificações de erro na interface. */
export function errorMessage(err: unknown, fallback = 'Tente novamente em instantes.'): string {
  return err instanceof Error && err.message ? err.message : fallback;
}

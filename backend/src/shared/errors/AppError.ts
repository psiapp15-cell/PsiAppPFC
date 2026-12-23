/**
 * Erro de domínio com status HTTP e código estável (doc, seção 22.3).
 *
 * `code` é o identificador que o front pode usar para decidir o que fazer
 * (ex.: `HORARIO_INDISPONIVEL` → recarregar horários). Quando não é informado,
 * o filtro global usa o código padrão do status (ver `defaultErrorCode`).
 */
export interface AppErrorOptions {
  code?: string;
  details?: unknown;
}

export class AppError extends Error {
  public readonly code?: string;
  public readonly details?: unknown;

  constructor(
    public readonly statusCode: number,
    message: string,
    options: AppErrorOptions = {}
  ) {
    super(message);
    this.name = 'AppError';
    this.code = options.code;
    this.details = options.details;
  }
}

export class NotImplementedError extends AppError {
  constructor(message = 'Recurso ainda não implementado.') {
    super(501, message, { code: 'NAO_IMPLEMENTADO' });
    this.name = 'NotImplementedError';
  }
}

/** Códigos usados em mais de um módulo. */
export const ErrorCodes = {
  VALIDACAO: 'VALIDACAO',
  FILTRO_NAO_PERMITIDO: 'FILTRO_NAO_PERMITIDO',
  CREDENCIAIS_INVALIDAS: 'CREDENCIAIS_INVALIDAS',
  TOKEN_INVALIDO: 'TOKEN_INVALIDO',
  // Etapa 3 (sessão segura)
  REFRESH_CONCORRENTE: 'REFRESH_CONCORRENTE',
  REFRESH_REUTILIZADO: 'REFRESH_REUTILIZADO',
  LOGIN_BLOQUEADO: 'LOGIN_BLOQUEADO',
  SENHA_ATUAL_INCORRETA: 'SENHA_ATUAL_INCORRETA',
  EMAIL_JA_CADASTRADO: 'EMAIL_JA_CADASTRADO',
  TENANT_INVALIDO: 'TENANT_INVALIDO',
  HORARIO_INDISPONIVEL: 'HORARIO_INDISPONIVEL',
  HORARIO_DUPLICADO: 'HORARIO_DUPLICADO',
  HORARIO_COM_CONSULTA: 'HORARIO_COM_CONSULTA',
  FORA_DA_JANELA: 'FORA_DA_JANELA',
  TRANSICAO_INVALIDA: 'TRANSICAO_INVALIDA',
  ALTERACAO_CONCORRENTE: 'ALTERACAO_CONCORRENTE',
  REAGENDAMENTO_PENDENTE: 'REAGENDAMENTO_PENDENTE',
  MENSAGEM_NAO_PERMITIDA: 'MENSAGEM_NAO_PERMITIDA',
  // Etapa 4 (prontuário)
  VINCULO_INEXISTENTE: 'VINCULO_INEXISTENTE',
  VINCULO_INATIVO: 'VINCULO_INATIVO',
  PRONTUARIO_ILEGIVEL: 'PRONTUARIO_ILEGIVEL',
  VINCULO_COM_CONSULTAS: 'VINCULO_COM_CONSULTAS',
  // Requisitos finais
  LINK_INVALIDO: 'LINK_INVALIDO',
  CONTA_COM_CONSULTAS: 'CONTA_COM_CONSULTAS',
  PROFISSIONAL_COM_CONSULTAS: 'PROFISSIONAL_COM_CONSULTAS',
  PEDIDO_EM_ANDAMENTO: 'PEDIDO_EM_ANDAMENTO',
} as const;

const DEFAULT_CODES: Record<number, string> = {
  400: 'DADOS_INVALIDOS',
  401: 'NAO_AUTENTICADO',
  403: 'ACESSO_NEGADO',
  404: 'NAO_ENCONTRADO',
  409: 'CONFLITO',
  422: 'REGRA_DE_NEGOCIO',
  429: 'LIMITE_EXCEDIDO',
  500: 'ERRO_INTERNO',
  501: 'NAO_IMPLEMENTADO',
};

export function defaultErrorCode(statusCode: number): string {
  return DEFAULT_CODES[statusCode] ?? (statusCode >= 500 ? 'ERRO_INTERNO' : 'ERRO');
}

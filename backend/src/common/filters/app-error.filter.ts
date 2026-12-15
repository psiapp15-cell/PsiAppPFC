import { STATUS_CODES } from 'node:http';
import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { AppError, defaultErrorCode } from '../../shared/errors/AppError';
import type { AuthenticatedRequest } from '../types/authenticated-request';

/**
 * Formato único de erro (doc, seção 22.3):
 *
 * {
 *   "statusCode": 409,
 *   "error": "Conflict",
 *   "code": "HORARIO_INDISPONIVEL",
 *   "message": "O horário selecionado não está mais disponível.",
 *   "details": { ... },          // opcional (ex.: erros de validação por campo)
 *   "requestId": "3f2c9a1e-...",
 *   "timestamp": "2026-12-13T14:05:00.000Z"
 * }
 *
 * Mudança da etapa 2: `error` passou a ser o nome do status HTTP. O texto legível
 * fica só em `message` (o front lê `message`).
 */
export interface ErrorBody {
  statusCode: number;
  error: string;
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
  timestamp: string;
}

export function buildErrorBody(
  statusCode: number,
  message: string,
  extra: { code?: string; details?: unknown; requestId?: string } = {}
): ErrorBody {
  return {
    statusCode,
    error: STATUS_CODES[statusCode] ?? 'Error',
    code: extra.code ?? defaultErrorCode(statusCode),
    message,
    ...(extra.details !== undefined ? { details: extra.details } : {}),
    ...(extra.requestId ? { requestId: extra.requestId } : {}),
    timestamp: new Date().toISOString(),
  };
}

/** Erros conhecidos do Prisma que não devem virar 500. */
function fromPrisma(e: Prisma.PrismaClientKnownRequestError): [number, string, string] | null {
  switch (e.code) {
    case 'P2002': // violação de unique (inclui os índices parciais de consulta ativa)
      return [409, 'Registro em conflito com outro já existente.', 'CONFLITO'];
    case 'P2025': // registro não encontrado em update/delete
      return [404, 'Registro não encontrado.', 'NAO_ENCONTRADO'];
    case 'P2003': // chave estrangeira inválida
      return [400, 'Referência inválida a outro registro.', 'REFERENCIA_INVALIDA'];
    default:
      return null;
  }
}

/**
 * Log de erro não tratado sem dados pessoais: erros do Prisma e de validação
 * costumam trazer os valores da consulta na mensagem (e-mail, texto, ids), então
 * em produção só vão nome, código e rota. Em desenvolvimento, a pilha completa.
 */
function logUnhandled(exception: unknown, requestId?: string) {
  const name = exception instanceof Error ? exception.name : typeof exception;
  const code = (exception as { code?: unknown })?.code;
  if (process.env.NODE_ENV === 'production') {
    console.error(`[erro não tratado] requestId=${requestId ?? '-'} tipo=${name}${code ? ` code=${String(code)}` : ''}`);
    return;
  }
  console.error(`[erro não tratado] requestId=${requestId ?? '-'}`, exception);
}

function bodyParserError(exception: unknown): [number, string] | null {
  const e = exception as { type?: unknown; status?: unknown };
  if (typeof e?.type !== 'string' || typeof e.status !== 'number') return null;
  if (e.type === 'entity.too.large') return [413, 'Corpo da requisição grande demais.'];
  if (e.type === 'entity.parse.failed') return [400, 'JSON inválido.'];
  if (e.status >= 400 && e.status < 500) return [e.status, 'Requisição inválida.'];
  return null;
}

@Catch()
export class AppErrorFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    const req = http.getRequest<AuthenticatedRequest>();
    const requestId = req?.requestId;

    const send = (status: number, message: string, extra: { code?: string; details?: unknown } = {}) =>
      res.status(status).json(buildErrorBody(status, message, { ...extra, requestId }));

    if (exception instanceof AppError) {
      return send(exception.statusCode, exception.message, {
        code: exception.code,
        details: exception.details,
      });
    }

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = fromPrisma(exception);
      if (mapped) return send(mapped[0], mapped[1], { code: mapped[2] });
    }

    // Erros do body-parser (corpo grande, JSON malformado, charset): vêm do Express
    // com `type` e `status` próprios. Mensagem fixa, sem ecoar o conteúdo enviado.
    const parser = bodyParserError(exception);
    if (parser) return send(parser[0], parser[1]);

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const raw =
        typeof body === 'string' ? body : (body as { message?: unknown }).message ?? exception.message;
      const message = Array.isArray(raw) ? raw.join('; ') : String(raw);
      return send(status, status === 404 ? 'Rota não encontrada.' : message);
    }

    logUnhandled(exception, requestId);
    return send(500, 'Erro interno do servidor.');
  }
}

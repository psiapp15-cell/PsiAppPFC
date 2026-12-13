import { randomUUID } from 'node:crypto';
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../types/authenticated-request';

const VALID_ID = /^[A-Za-z0-9._:-]{8,100}$/;

/**
 * Atribui um id a cada requisição (reaproveita o `x-request-id` recebido quando
 * tem formato seguro) e o devolve no header da resposta. O mesmo id aparece no
 * corpo dos erros (doc, seção 22.3), o que facilita achar a falha no log.
 */
export function requestIdMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const id = incoming && VALID_ID.test(incoming) ? incoming : randomUUID();
  req.requestId = id;
  res.setHeader('x-request-id', id);
  next();
}

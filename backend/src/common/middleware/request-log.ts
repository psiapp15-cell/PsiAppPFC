import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from '../types/authenticated-request';

/**
 * RNF-011: uma linha JSON por requisição da API. Só dados técnicos: sem corpo,
 * sem query string, sem cookie, sem IP e sem usuário. Ids do caminho são trocados por ":id".
 */
export function requestLogMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const start = process.hrtime.bigint();
  const path = req.path.replace(/\/(?=[^/]*\d)[A-Za-z0-9_-]{16,}(?=\/|$)/g, '/:id');
  res.on('finish', () => {
    console.log(
      JSON.stringify({
        level: res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
        time: new Date().toISOString(),
        method: req.method,
        path,
        status: res.statusCode,
        ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
        requestId: req.requestId,
      })
    );
  });
  next();
}

import type { NextFunction, Request, Response } from 'express';
import { buildErrorBody } from '../filters/app-error.filter';
import type { AuthenticatedRequest } from '../types/authenticated-request';

/** Nenhuma resposta da API vai para cache (dados pessoais e de saúde). */
export function noStoreMiddleware(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  next();
}

/**
 * HTTPS obrigatório (produção). Atrás de proxy, `req.secure` só é confiável com
 * TRUST_PROXY_HOPS configurado. Recusa em vez de redirecionar: redirecionar uma
 * chamada de API com token por HTTP já teria exposto o token.
 */
export function httpsOnlyMiddleware(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.secure || req.path === '/health') return next();
  res
    .status(403)
    .json(
      buildErrorBody(403, 'A API só aceita conexões HTTPS.', {
        code: 'HTTPS_OBRIGATORIO',
        requestId: req.requestId,
      })
    );
}

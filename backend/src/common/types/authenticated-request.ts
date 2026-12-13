import type { Request } from 'express';
import type { JwtPayload } from '../../shared/utils/jwt';

export interface AuthenticatedRequest extends Request {
  user?: JwtPayload;
  tenantId?: string;
  /** Identificador da requisição (header `x-request-id`), devolvido nos erros. */
  requestId?: string;
}

import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';

/** Dados de identidade carregados no access token. */
export interface JwtPayload {
  sub: string;
  role: string;
  tenantId: string;
}

/**
 * Só o access token é JWT. Desde a etapa 3 o refresh token é um valor aleatório
 * opaco guardado como hash na tabela Session (ver modules/auth/session.ts).
 *
 * O claim `typ: 'access'` continua obrigatório: tokens antigos (refresh JWT da
 * etapa 2 ou tokens sem tipo) são recusados como access.
 */
interface TypedPayload extends JwtPayload {
  typ: 'access';
}

export function signAccessToken(payload: JwtPayload): string {
  const options: SignOptions = {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  };
  const body: TypedPayload = {
    sub: payload.sub,
    role: payload.role,
    tenantId: payload.tenantId,
    typ: 'access',
  };
  return jwt.sign(body, env.JWT_SECRET, options);
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET) as Partial<TypedPayload> & { typ?: string };
  if (decoded.typ !== 'access' || !decoded.sub || !decoded.role || !decoded.tenantId) {
    throw new Error('Token não é do tipo access.');
  }
  return { sub: decoded.sub, role: decoded.role, tenantId: decoded.tenantId };
}

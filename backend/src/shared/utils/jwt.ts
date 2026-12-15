import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';

/** Dados de identidade carregados no access token. */
export interface JwtPayload {
  sub: string;
  role: string;
  tenantId: string;
  /**
   * Família da sessão de login (Session.familyId). O JwtAuthGuard confere no
   * banco se a família ainda está ativa: logout, reuso detectado ou troca de
   * senha derrubam também o access token, sem esperar ele vencer.
   */
  sid: string;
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
    sid: payload.sid,
    typ: 'access',
  };
  return jwt.sign(body, env.JWT_SECRET, { ...options, algorithm: 'HS256' });
}

export function verifyAccessToken(token: string): JwtPayload {
  // Algoritmo fixo: recusa "none" e troca de algoritmo (alg confusion).
  const decoded = jwt.verify(token, env.JWT_SECRET, { algorithms: ['HS256'] }) as Partial<TypedPayload> & {
    typ?: string;
  };
  if (decoded.typ !== 'access' || !decoded.sub || !decoded.role || !decoded.tenantId || !decoded.sid) {
    throw new Error('Token não é do tipo access.');
  }
  return { sub: decoded.sub, role: decoded.role, tenantId: decoded.tenantId, sid: decoded.sid };
}

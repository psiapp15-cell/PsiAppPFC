import jwt, { type SignOptions } from 'jsonwebtoken';
import { env } from '../../config/env';

/** Dados de identidade carregados nos tokens. */
export interface JwtPayload {
  sub: string;
  role: string;
  tenantId: string;
}

type TokenType = 'access' | 'refresh';

interface TypedPayload extends JwtPayload {
  typ: TokenType;
}

const ACCESS_SECRET = env.JWT_SECRET;
const REFRESH_SECRET = env.JWT_REFRESH_SECRET ?? env.JWT_SECRET;

function sign(payload: JwtPayload, typ: TokenType, secret: string, expiresIn: string): string {
  const options: SignOptions = { expiresIn: expiresIn as SignOptions['expiresIn'] };
  const body: TypedPayload = {
    sub: payload.sub,
    role: payload.role,
    tenantId: payload.tenantId,
    typ,
  };
  return jwt.sign(body, secret, options);
}

function verify(token: string, typ: TokenType, secret: string): JwtPayload {
  const decoded = jwt.verify(token, secret) as Partial<TypedPayload>;
  // Sem o claim correto o token é recusado: o refresh (7 dias) não pode ser
  // usado como access token, nem o access como refresh.
  if (decoded.typ !== typ || !decoded.sub || !decoded.role || !decoded.tenantId) {
    throw new Error(`Token não é do tipo ${typ}.`);
  }
  return { sub: decoded.sub, role: decoded.role, tenantId: decoded.tenantId };
}

export function signAccessToken(payload: JwtPayload): string {
  return sign(payload, 'access', ACCESS_SECRET, env.JWT_ACCESS_EXPIRES_IN);
}

export function signRefreshToken(payload: JwtPayload): string {
  return sign(payload, 'refresh', REFRESH_SECRET, env.JWT_REFRESH_EXPIRES_IN);
}

export function verifyAccessToken(token: string): JwtPayload {
  return verify(token, 'access', ACCESS_SECRET);
}

export function verifyRefreshToken(token: string): JwtPayload {
  return verify(token, 'refresh', REFRESH_SECRET);
}

export type ApiUserRole = 'PATIENT' | 'PSYCHOLOGIST' | 'ADMIN';

/** Corpo de POST /auth/register (RF-001 e RF-003). Campos extras são recusados pela API. */
export interface RegisterRequest {
  /** Opcional: sem ele a API usa o tenant público. */
  tenantId?: string;
  name: string;
  email: string;
  password: string;
  role: 'PATIENT' | 'PSYCHOLOGIST';
  acceptTerms: boolean;
  /** Convite de clínica (link recebido pelo psicólogo). */
  inviteToken?: string;
  // Paciente
  phone?: string;
  /** AAAA-MM-DD; a API exige 18 anos ou mais. */
  birthDate?: string;
  // Psicólogo
  crp?: string;
  specialty?: string;
  approach?: string;
  bio?: string;
  sessionPriceCents?: number;
  city?: string;
  state?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: ApiUserRole;
  tenantId: string;
}

/** O refresh token não vem no corpo: a API grava em cookie httpOnly (etapa 3). */
export interface LoginResponse {
  user: AuthUser;
  accessToken: string;
}

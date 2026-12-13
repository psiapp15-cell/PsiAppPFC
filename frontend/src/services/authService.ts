import { TENANT_ID, USE_MOCKS } from '../config/runtime';
import { apiRequest, clearSession, saveSession } from './apiClient';
import { delay } from './http';
import { currentPatient, currentPsychologist } from '../mocks/data';
import type {
  ApiUserRole,
  AuthUser,
  LoginRequest,
  LoginResponse,
  RegisterRequest,
  User,
} from '../types';

const MOCK_TENANT = 'demo-tenant';

export function toApiRole(role: User['role']): ApiUserRole {
  return role === 'psychologist' ? 'PSYCHOLOGIST' : 'PATIENT';
}

function mockAuthUser(role: User['role']): AuthUser {
  const u = role === 'psychologist' ? currentPsychologist : currentPatient;
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: toApiRole(role),
    tenantId: MOCK_TENANT,
  };
}

export async function login(input: LoginRequest): Promise<LoginResponse> {
  if (USE_MOCKS) {
    return delay({
      user: mockAuthUser('patient'),
      accessToken: 'mock-access-token',
      refreshToken: 'mock-refresh-token',
    });
  }
  const res = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: input,
    auth: false,
  });
  // Guarda os dois tokens: o refresh permite renovar a sessão ao receber 401.
  saveSession({
    accessToken: res.accessToken,
    refreshToken: res.refreshToken,
    tenantId: res.user.tenantId,
  });
  return res;
}

/** Remove campos vazios: a API recusa campos não declarados e valida os opcionais. */
function compact(input: RegisterRequest): RegisterRequest {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input)) {
    if (typeof v === 'string' ? v.trim() !== '' : v !== undefined) {
      // A senha vai exatamente como digitada.
      out[k] = typeof v === 'string' && k !== 'password' ? v.trim() : v;
    }
  }
  return out as unknown as RegisterRequest;
}

export async function register(input: RegisterRequest): Promise<AuthUser> {
  if (USE_MOCKS) {
    return delay(mockAuthUser(input.role === 'PSYCHOLOGIST' ? 'psychologist' : 'patient'));
  }
  return apiRequest<AuthUser>('/auth/register', {
    method: 'POST',
    body: compact({ ...input, tenantId: input.tenantId ?? TENANT_ID }),
    auth: false,
  });
}

export async function me(): Promise<AuthUser> {
  if (USE_MOCKS) {
    return delay(mockAuthUser('patient'));
  }
  return apiRequest<AuthUser>('/auth/me');
}

export function logout(): void {
  clearSession();
}

import { TENANT_ID, USE_MOCKS } from '../config/runtime';
import { apiRequest, clearSession, saveSession } from './apiClient';
import { ApiError, delay } from './http';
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
    });
  }
  const res = await apiRequest<LoginResponse>('/auth/login', {
    method: 'POST',
    body: input,
    auth: false,
  });
  // Só o access fica no navegador; o refresh veio no cookie httpOnly.
  saveSession({ accessToken: res.accessToken, tenantId: res.user.tenantId });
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

/**
 * Sai: limpa a sessão local na hora e pede à API para revogar a sessão e apagar
 * o cookie. Sem conexão a saída local continua valendo; a sessão no servidor
 * vence sozinha (SESSION_TTL_DAYS).
 */
export async function logout(): Promise<void> {
  clearSession();
  if (USE_MOCKS) return;
  try {
    await apiRequest<void>('/auth/logout', { method: 'POST', auth: false });
  } catch {
    // ignora: o usuário já saiu localmente.
  }
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

/** Troca de senha (POST /auth/password). A API derruba as outras sessões do usuário. */
export async function changePassword(input: ChangePasswordRequest): Promise<{ revokedSessions: number }> {
  if (USE_MOCKS) {
    if (input.currentPassword.length === 0) {
      throw new ApiError('Senha atual incorreta.', { status: 400, code: 'SENHA_ATUAL_INCORRETA' });
    }
    return delay({ revokedSessions: 0 }, 400);
  }
  return apiRequest('/auth/password', { method: 'POST', body: input });
}

/** LGPD: cópia dos próprios dados (GET /users/me/export), baixada como JSON. */
export async function exportMyData(): Promise<unknown> {
  if (USE_MOCKS) {
    return delay(
      { generatedAt: new Date().toISOString(), notes: ['Modo demonstração: sem dados reais.'] },
      300
    );
  }
  return apiRequest('/users/me/export');
}

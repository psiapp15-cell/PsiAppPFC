import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { notifications } from '@mantine/notifications';
import type { AuthUser, RegisterRequest, User, UserRole } from '../types';
import { currentPatient, currentPsychologist } from '../mocks/data';
import * as authService from '../services/authService';
import { USE_MOCKS } from '../config/runtime';
import {
  mockUserForRole,
  readMockAuthFromPath,
  roleFromPath,
} from '../utils/demoAuth';
import { refreshAccessToken, setSessionExpiredHandler } from '../services/apiClient';
import { queryClient } from '../queryClient';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;

  login: (role: UserRole) => void;

  signIn: (email: string, password: string) => Promise<UserRole>;
  /** Cadastro real (RF-001/RF-003) seguido de login com as mesmas credenciais. */
  signUp: (input: RegisterRequest) => Promise<UserRole>;
  logout: () => void;
}

function toFrontRole(role: AuthUser['role']): UserRole {
  if (role === 'ADMIN') return 'clinic';
  return role === 'PATIENT' ? 'patient' : 'psychologist';
}

function initialAuthState() {
  const fromPath = readMockAuthFromPath();
  if (fromPath) return fromPath;

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('psiapp-auth');
      if (raw) {
        const parsed = JSON.parse(raw) as {
          state?: { user?: User | null; isAuthenticated?: boolean };
        };
        // Modo API: o access token não sobrevive ao recarregar (fica só em
        // memória). O usuário salvo (dados de exibição, sem segredo) mantém a
        // tela; a sessão real é conferida logo abaixo pelo cookie (refresh).
        if (parsed.state?.user) {
          return {
            user: parsed.state.user,
            isAuthenticated: !!parsed.state.isAuthenticated,
          };
        }
      }
    } catch {
      // ignore
    }
  }

  if (USE_MOCKS) {
    return { user: currentPatient, isAuthenticated: true };
  }

  return { user: null, isAuthenticated: false };
}

const boot = initialAuthState();

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      user: boot.user,
      isAuthenticated: boot.isAuthenticated,
      login: (role) =>
        set({
          user: role === 'patient' ? currentPatient : currentPsychologist,
          isAuthenticated: true,
        }),
      signIn: async (email, password) => {
        const res = await authService.login({ email, password });
        const role = toFrontRole(res.user.role);
        set({
          user: {
            id: res.user.id,
            name: res.user.name,
            email: res.user.email,
            role,
          },
          isAuthenticated: true,
        });
        return role;
      },
      signUp: async (input) => {
        await authService.register(input);
        if (USE_MOCKS) {
          const role: UserRole = input.role === 'PSYCHOLOGIST' ? 'psychologist' : 'patient';
          set({ user: mockUserForRole(role), isAuthenticated: true });
          return role;
        }
        const res = await authService.login({ email: input.email, password: input.password });
        const role = toFrontRole(res.user.role);
        set({
          user: { id: res.user.id, name: res.user.name, email: res.user.email, role },
          isAuthenticated: true,
        });
        return role;
      },
      logout: () => {
        // Não espera a API: a tela de login abre na hora (etapa 3: logout no servidor).
        void authService.logout();
        queryClient.clear();
        set({ user: null, isAuthenticated: false });
      },
    }),
    {
      name: 'psiapp-auth',
      merge: (persisted, current) => {
        const merged = {
          ...current,
          ...(persisted as Partial<AuthState>),
        };
        if (USE_MOCKS) {
          const role = roleFromPath();
          if (role) {
            merged.user = mockUserForRole(role);
            merged.isAuthenticated = true;
          }
        }
        return merged;
      },
    }
  )
);

function onSessionExpired() {
  queryClient.clear();
  useAuthStore.setState({ user: null, isAuthenticated: false });
  notifications.show({
    id: 'session-expired',
    color: 'yellow',
    title: 'Sessão encerrada',
    message: 'Sua sessão expirou. Entre novamente para continuar.',
  });
}

// Sessão que não pôde ser renovada (refresh expirado/inválido): volta para o login.
setSessionExpiredHandler(onSessionExpired);

/**
 * Modo API, página recarregada com usuário salvo: confere a sessão pelo cookie
 * já na abertura (o access token não foi guardado). Cookie inválido = login.
 * Sem conexão: mantém a tela; a próxima chamada tenta de novo.
 */
export async function restoreSession(): Promise<void> {
  if (USE_MOCKS || !useAuthStore.getState().isAuthenticated) return;
  const outcome = await refreshAccessToken();
  if (outcome === 'invalid') onSessionExpired();
}

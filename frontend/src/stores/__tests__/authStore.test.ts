import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useAuthStore } from '../authStore';

describe('authStore (login simulado por papel)', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
  });

  it('login como paciente define usuário paciente autenticado', () => {
    useAuthStore.getState().login('patient');
    const { user, isAuthenticated } = useAuthStore.getState();
    expect(isAuthenticated).toBe(true);
    expect(user?.role).toBe('patient');
  });

  it('login como psicólogo define usuário psicólogo autenticado', () => {
    useAuthStore.getState().login('psychologist');
    const { user, isAuthenticated } = useAuthStore.getState();
    expect(isAuthenticated).toBe(true);
    expect(user?.role).toBe('psychologist');
  });

  it('logout limpa a sessão', () => {
    useAuthStore.getState().login('patient');
    useAuthStore.getState().logout();
    const { user, isAuthenticated } = useAuthStore.getState();
    expect(isAuthenticated).toBe(false);
    expect(user).toBeNull();
  });

  it('signIn no modo mock autentica e retorna o papel', async () => {
    const role = await useAuthStore.getState().signIn('camila.souza@email.com', '123456');
    expect(role).toBe('patient');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.email).toBe('camila.souza@email.com');
  });
});

describe('authStore (etapa 2)', () => {
  beforeEach(() => {
    useAuthStore.getState().logout();
    localStorage.clear();
  });

  it('signUp no modo demonstração entra com o perfil cadastrado', async () => {
    const role = await useAuthStore.getState().signUp({
      name: 'Dra. Nova',
      email: 'nova@ex.com',
      password: 'senha1234',
      role: 'PSYCHOLOGIST',
      crp: '06/123456',
    });
    expect(role).toBe('psychologist');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('sessão que não pode ser renovada desloga o usuário', async () => {
    const { apiRequest, saveSession } = await import('../../services/apiClient');
    useAuthStore.getState().login('patient');
    saveSession({ accessToken: 'velho', refreshToken: 'vencido' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ message: 'expirado' }), { status: 401 }))
    );

    await expect(apiRequest('/appointments/me')).rejects.toMatchObject({ code: 'SESSAO_EXPIRADA' });

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().user).toBeNull();
    vi.unstubAllGlobals();
  });
});

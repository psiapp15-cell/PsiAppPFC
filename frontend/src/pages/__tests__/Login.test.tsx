import { describe, it, expect, beforeEach } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/renderWithProviders';
import { Login, mockRoleFor } from '../Login';
import { useAuthStore } from '../../stores/authStore';

describe('Tela de login (modo demonstração)', () => {
  beforeEach(() => useAuthStore.getState().logout());

  it('renderiza campos, seletor de perfil e aviso de modo demonstração', () => {
    renderWithProviders(<Login />, { route: '/login' });
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/senha/i)).toBeInTheDocument();
    expect(screen.getByText('Sou Paciente')).toBeInTheDocument();
    expect(screen.getByText('Sou Psicólogo')).toBeInTheDocument();
    expect(screen.getByText('Modo demonstração')).toBeInTheDocument();
  });

  it('login simulado autentica como paciente por padrão', async () => {
    renderWithProviders(<Login />, { route: '/login' });
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }));
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().user?.role).toBe('patient');
  });

  it('seleção de perfil psicólogo troca o e-mail demo e entra como psicóloga', async () => {
    renderWithProviders(<Login />, { route: '/login' });
    await userEvent.click(screen.getByText('Sou Psicólogo'));
    expect(screen.getByLabelText(/e-mail/i)).toHaveValue('ana.costa@email.com');
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }));
    expect(useAuthStore.getState().user?.role).toBe('psychologist');
  });

  it('e-mail da Camila com "Sou Psicólogo" entra como paciente (o e-mail decide)', async () => {
    renderWithProviders(<Login />, { route: '/login' });
    await userEvent.click(screen.getByText('Sou Psicólogo'));
    const email = screen.getByLabelText(/e-mail/i);
    await userEvent.clear(email);
    await userEvent.type(email, 'camila.souza@email.com');
    await userEvent.click(screen.getByRole('button', { name: /entrar/i }));
    expect(useAuthStore.getState().user).toMatchObject({ role: 'patient', name: 'Camila Souza' });
  });
});

describe('mockRoleFor', () => {
  it('e-mails demo decidem o perfil; outros usam o seletor', () => {
    expect(mockRoleFor('CAMILA.SOUZA@email.com ', 'psychologist')).toBe('patient');
    expect(mockRoleFor('ana.costa@email.com', 'patient')).toBe('psychologist');
    expect(mockRoleFor('qualquer@ex.com', 'psychologist')).toBe('psychologist');
  });
});

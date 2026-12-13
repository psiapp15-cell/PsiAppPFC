import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';

vi.mock('../../config/runtime', () => ({
  USE_MOCKS: false,
  API_URL: 'http://api.test/api',
  TENANT_ID: undefined,
}));

import { renderWithProviders } from '../../test/renderWithProviders';
import { Login } from '../Login';

describe('Tela de login (modo API)', () => {
  it('não mostra seletor de perfil nem aviso de demonstração: o perfil vem da conta', () => {
    renderWithProviders(<Login />, { route: '/login' });
    expect(screen.queryByText('Sou Psicólogo')).not.toBeInTheDocument();
    expect(screen.queryByText('Modo demonstração')).not.toBeInTheDocument();
    expect(screen.getByText(/o perfil vem da sua conta/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toHaveValue('');
  });
});

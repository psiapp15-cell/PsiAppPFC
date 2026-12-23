import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes } from 'react-router-dom';
import { renderWithProviders } from '../../../test/renderWithProviders';
import { NotificationBell } from '../NotificationBell';

describe('sino de notificações', () => {
  it('clicar em "Nova solicitação de consulta" abre Solicitações', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/psychologist/dashboard" element={<NotificationBell audience="psychologist" />} />
        <Route path="/psychologist/requests" element={<p>Tela de solicitações</p>} />
      </Routes>,
      { route: '/psychologist/dashboard' }
    );

    await userEvent.click(await screen.findByRole('button', { name: /notificações/i }));
    await userEvent.click(await screen.findByRole('button', { name: /^Nova solicitação de consulta/ }));

    expect(await screen.findByText('Tela de solicitações')).toBeInTheDocument();
  });
});

import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../../test/renderWithProviders';
import { ChangePasswordModal, validateNewPassword } from '../ChangePasswordModal';

describe('troca de senha (tela)', () => {
  it('regra da nova senha igual à do backend', () => {
    expect(validateNewPassword('curta1')).not.toBeNull();
    expect(validateNewPassword('semnumero')).not.toBeNull();
    expect(validateNewPassword('12345678')).not.toBeNull();
    expect(validateNewPassword('a1'.repeat(37))).not.toBeNull();
    expect(validateNewPassword('novaSenha9')).toBeNull();
  });

  it('não envia com confirmação diferente', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ChangePasswordModal opened onClose={() => {}} />);
    await user.type(await screen.findByLabelText('Senha atual'), 'senha1234');
    await user.type(screen.getByLabelText('Nova senha'), 'novaSenha9');
    await user.type(screen.getByLabelText('Confirme a nova senha'), 'outraSenha9');
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText('As senhas não conferem')).toBeInTheDocument();
  });

  it('nova senha igual à atual é recusada', async () => {
    const user = userEvent.setup();
    renderWithProviders(<ChangePasswordModal opened onClose={() => {}} />);
    await user.type(await screen.findByLabelText('Senha atual'), 'senha1234');
    await user.type(screen.getByLabelText('Nova senha'), 'senha1234');
    await user.type(screen.getByLabelText('Confirme a nova senha'), 'senha1234');
    await user.click(screen.getByRole('button', { name: 'Salvar nova senha' }));
    expect(await screen.findByText(/diferente da atual/i)).toBeInTheDocument();
  });
});

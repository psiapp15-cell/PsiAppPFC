import { describe, it, expect } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/renderWithProviders';
import { PsychologistRecord } from '../PsychologistRecord';

// Modo demonstração: Camila (pt1) e Rafael (pt2) com vínculo ativo; Beatriz (pt3) encerrado.

describe('Tela de prontuário', () => {
  it('lista pacientes vinculados e não abre conteúdo sem seleção', async () => {
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record' });
    expect(await screen.findByText('Camila Souza')).toBeInTheDocument();
    expect(screen.getByText('Selecione um paciente')).toBeInTheDocument();
    expect(screen.queryByText(/respiração diafragmática/i)).not.toBeInTheDocument();
    expect(screen.getByText(/criptografado/i)).toBeInTheDocument();
  });

  it('abre registros com adendos ao escolher o paciente', async () => {
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt1' });
    expect(await screen.findByText(/respiração diafragmática/i)).toBeInTheDocument();
    expect(screen.getByText(/3 a 4 episódios/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^Adendo •/).length).toBe(1);
  });

  it('salva novo registro e mostra na lista', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt2' });
    const box = await screen.findByLabelText('Novo registro');
    const save = screen.getByRole('button', { name: 'Salvar registro' });
    expect(save).toBeDisabled();

    await user.type(box, 'Primeira sessão: queixa de estresse no trabalho.');
    await user.click(save);

    await waitFor(() => expect(screen.getByLabelText('Novo registro')).toHaveValue(''));
    const saved = await screen.findByText('Primeira sessão: queixa de estresse no trabalho.', {
      selector: 'article p',
    });
    expect(saved).toBeInTheDocument();
  });

  it('adiciona adendo a um registro', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt1' });
    const entry = (await screen.findByText(/reestruturação cognitiva/i)).closest('article')!;
    await user.click(within(entry as HTMLElement).getByRole('button', { name: /adicionar adendo/i }));
    await user.type(within(entry as HTMLElement).getByLabelText('Adendo'), 'Complemento da sessão 8.');
    await user.click(within(entry as HTMLElement).getByRole('button', { name: 'Salvar adendo' }));
    expect(
      await screen.findByText('Complemento da sessão 8.', { selector: 'article p' })
    ).toBeInTheDocument();
  });

  it('vínculo encerrado fica só leitura', async () => {
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt3' });
    expect(await screen.findByText(/alta por acordo mútuo/i)).toBeInTheDocument();
    expect(screen.getByText(/só para leitura/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Novo registro')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /adicionar adendo/i })).not.toBeInTheDocument();
  });

  it('paciente sem vínculo mostra erro, sem conteúdo', async () => {
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt999' });
    expect(await screen.findByText(/sem vínculo terapêutico/i)).toBeInTheDocument();
  });

  // Por último: muda o estado do mock (Rafael passa a ter vínculo encerrado).
  it('encerra vínculo após confirmação e o prontuário vira só leitura', async () => {
    const user = userEvent.setup();
    renderWithProviders(<PsychologistRecord />, { route: '/psychologist/record?paciente=pt2' });
    await user.click(await screen.findByRole('button', { name: 'Encerrar vínculo' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/motivo/i), 'Alta terapêutica');
    await user.click(within(dialog).getByRole('button', { name: 'Encerrar vínculo' }));

    expect(await screen.findByText(/vínculo não está ativo/i)).toBeInTheDocument();
    expect(screen.queryByLabelText('Novo registro')).not.toBeInTheDocument();
    // O modal some com transição; espera sair do DOM.
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Encerrar vínculo' })).not.toBeInTheDocument()
    );
  });
});

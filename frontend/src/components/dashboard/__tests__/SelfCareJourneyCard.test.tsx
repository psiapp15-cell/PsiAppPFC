import { beforeEach, describe, it, expect } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { renderWithProviders } from '../../../test/renderWithProviders';
import { SelfCareJourneyCard, selfCareMessage } from '../SelfCareJourneyCard';
import { useSelfCareStore } from '../../../stores/selfCareStore';

describe('Jornada de autocuidado', () => {
  beforeEach(() => {
    useSelfCareStore.setState({ day: '2000-01-01', done: {} });
  });

  it('começa em 0 de 5 e sobe ao marcar uma atividade', async () => {
    renderWithProviders(<SelfCareJourneyCard />);
    expect(screen.getByText('0')).toBeInTheDocument();
    expect(screen.getByText('de 5 hoje')).toBeInTheDocument();
    expect(screen.getByText('Comece seu dia')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /ver atividades/i }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('checkbox', { name: /respiração quadrada/i }));

    expect(screen.getByText('1')).toBeInTheDocument();
    expect(within(dialog).getByText(/1 de 5 feitas hoje/)).toBeInTheDocument();
    expect(screen.getByText('Você está indo bem!')).toBeInTheDocument();
  });

  it('marcações de outro dia não contam', () => {
    act(() => useSelfCareStore.setState({ day: '2000-01-01', done: { anon: ['respiracao', 'sono'] } }));
    renderWithProviders(<SelfCareJourneyCard />);
    expect(screen.getByText('0')).toBeInTheDocument();
  });

  it('mensagem acompanha o progresso', () => {
    expect(selfCareMessage(0, 5).title).toBe('Comece seu dia');
    expect(selfCareMessage(3, 5).title).toBe('Você está indo bem!');
    expect(selfCareMessage(5, 5).title).toBe('Dia completo!');
  });
});

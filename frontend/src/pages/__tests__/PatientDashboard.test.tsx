import { describe, it, expect } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { renderWithProviders } from '../../test/renderWithProviders';
import { PatientDashboard } from '../PatientDashboard';

function LocationProbe() {
  const { pathname, search } = useLocation();
  return <div data-testid="location">{pathname + search}</div>;
}

function renderDashboard() {
  renderWithProviders(
    <>
      <PatientDashboard />
      <LocationProbe />
    </>,
    { route: '/patient/dashboard' }
  );
}

const location = () => screen.getByTestId('location').textContent;

describe('Painel do paciente: todos os botões levam a algum lugar', () => {
  it.each([
    ['Buscar psicólogos', '/patient/search'],
    ['Encontrar psicólogo', '/patient/search'],
    ['Ver psicólogos on-line', '/patient/search?modalidade=online'],
    ['Ver tudo', '/patient/appointments/realizadas'],
    ['Mensagens', '/patient/messages'],
    ['Minhas consultas', '/patient/appointments'],
    ['Ver perfil', '/patient/psychologist/p1'],
    ['Enviar mensagem', '/patient/messages'],
  ])('"%s" navega para %s', (name, to) => {
    renderDashboard();
    const button = screen.getAllByRole('button', { name: new RegExp(name, 'i') })[0];
    fireEvent.click(button);
    expect(location()).toBe(to);
  });

  it('"Ver atividades" abre as atividades de autocuidado', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /ver atividades/i }));
    expect(await screen.findByText('Respiração quadrada')).toBeInTheDocument();
  });

  it('"Recursos de apoio" mostra os canais de emergência', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /recursos de apoio/i }));
    expect(await screen.findByText(/não é um canal de emergência/i)).toBeInTheDocument();
    expect(screen.getByText(/Ligue 188/)).toBeInTheDocument();
  });
});

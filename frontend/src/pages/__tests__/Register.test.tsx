import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '../../test/renderWithProviders';
import { Register, toRegisterRequest, validateRegister, type RegisterFormValues } from '../Register';
import { useAuthStore } from '../../stores/authStore';

const valid: RegisterFormValues = {
  name: 'Camila Souza',
  email: 'camila@ex.com',
  password: 'senha1234',
  confirmPassword: 'senha1234',
  birthDate: '1995-03-20',
  phone: '',
  crp: '06/123456',
  specialty: 'Ansiedade',
  approach: 'TCC',
  bio: '',
  price: '',
  city: '',
  state: '',
  acceptTerms: true,
};

describe('Tela de cadastro', () => {
  beforeEach(() => useAuthStore.getState().logout());

  it('renderiza campos de cadastro e seletor de perfil', () => {
    renderWithProviders(<Register />, { route: '/register' });
    expect(screen.getByRole('button', { name: 'Criar conta' })).toBeInTheDocument();
    expect(screen.getByLabelText(/nome completo/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/e-mail/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^senha/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/confirmar senha/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/data de nascimento/i)).toBeInTheDocument();
    expect(screen.getByText('Sou Paciente')).toBeInTheDocument();
    expect(screen.getByText('Sou Psicólogo')).toBeInTheDocument();
  });

  it('perfil psicólogo pede CRP e dados profissionais', async () => {
    renderWithProviders(<Register />, { route: '/register' });
    await userEvent.click(screen.getByText('Sou Psicólogo'));
    expect(screen.getByLabelText(/crp/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/abordagem/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/data de nascimento/i)).not.toBeInTheDocument();
  });

  it('mostra os erros antes de enviar (senhas diferentes, campos obrigatórios)', async () => {
    renderWithProviders(<Register />, { route: '/register' });
    await userEvent.type(screen.getByLabelText(/^senha/i), 'senha1234');
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), 'outra1234');
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('As senhas não conferem.')).toBeInTheDocument();
    expect(screen.getByText('Informe seu nome completo.')).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });

  it('cadastro simulado (modo demonstração) entra com o perfil escolhido', async () => {
    renderWithProviders(<Register />, { route: '/register' });
    await userEvent.click(screen.getByText('Sou Psicólogo'));
    await userEvent.type(screen.getByLabelText(/nome completo/i), 'Dra. Teste');
    await userEvent.type(screen.getByLabelText(/e-mail/i), 'teste@ex.com');
    await userEvent.type(screen.getByLabelText(/crp/i), '06/123456');
    await userEvent.type(screen.getByLabelText(/^senha/i), 'senha1234');
    await userEvent.type(screen.getByLabelText(/confirmar senha/i), 'senha1234');
    // Sem o aceite dos termos (RF-021) o cadastro não segue.
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    expect(await screen.findByText('É preciso aceitar para criar a conta.')).toBeInTheDocument();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    await userEvent.click(screen.getByRole('checkbox', { name: /li e aceito/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Criar conta' }));
    await vi.waitFor(() => expect(useAuthStore.getState().user?.role).toBe('psychologist'), { timeout: 3000 });
  });
});

describe('regras do cadastro (RF-001 / RF-003)', () => {
  it('aceita paciente válido', () => {
    expect(validateRegister(valid, 'patient')).toEqual({});
  });

  it('senha precisa de letras e números', () => {
    expect(validateRegister({ ...valid, password: 'somenteletras', confirmPassword: 'somenteletras' }, 'patient').password)
      .toMatch(/letras e números/);
  });

  it('paciente precisa ter 18 anos', () => {
    const recent = new Date();
    recent.setFullYear(recent.getFullYear() - 15);
    const ymd = recent.toISOString().slice(0, 10);
    expect(validateRegister({ ...valid, birthDate: ymd }, 'patient').birthDate).toMatch(/18 anos/);
  });

  it('psicólogo precisa de CRP no formato região/número', () => {
    expect(validateRegister({ ...valid, crp: '123' }, 'psychologist').crp).toMatch(/CRP inválido/);
    expect(validateRegister({ ...valid, crp: 'CRP 06/123456' }, 'psychologist')).toEqual({});
  });

  it('corpo enviado tem só os campos do perfil escolhido', () => {
    expect(toRegisterRequest(valid, 'patient')).toEqual({
      name: 'Camila Souza',
      email: 'camila@ex.com',
      password: 'senha1234',
      role: 'PATIENT',
      acceptTerms: true,
      birthDate: '1995-03-20',
      phone: '',
    });
    expect(toRegisterRequest(valid, 'psychologist')).toMatchObject({ role: 'PSYCHOLOGIST', crp: '06/123456' });
    expect(toRegisterRequest(valid, 'psychologist')).not.toHaveProperty('birthDate');
  });
});

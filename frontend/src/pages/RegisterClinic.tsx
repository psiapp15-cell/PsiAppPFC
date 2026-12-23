import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, PasswordInput, Stack, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { AuthShell } from './AuthShell';
import { TermsCheckbox } from '../components/common/TermsCheckbox';
import { DemoModeAlert } from '../components/common/DemoModeNotice';
import { validateNewPassword } from '../components/layout/ChangePasswordModal';
import { USE_MOCKS } from '../config/runtime';
import { registerClinic } from '../services/clinicService';
import { ApiError, errorMessage } from '../services/http';
import { useAuthStore } from '../stores/authStore';

export function RegisterClinic() {
  const navigate = useNavigate();
  const signIn = useAuthStore((s) => s.signIn);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const form = useForm({
    initialValues: { clinicName: '', name: '', email: '', password: '', acceptTerms: false },
    validate: {
      clinicName: (v) => (v.trim().length < 2 ? 'Informe o nome da clínica.' : null),
      name: (v) => (v.trim().length < 2 ? 'Informe seu nome completo.' : null),
      email: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? null : 'E-mail inválido.'),
      password: validateNewPassword,
      acceptTerms: (v) => (v ? null : 'É preciso aceitar para continuar.'),
    },
  });

  const submit = form.onSubmit(async (values) => {
    setLoading(true);
    setError('');
    try {
      await registerClinic({ ...values, email: values.email.trim() });
      await signIn(values.email.trim(), values.password);
      navigate('/clinic/team');
    } catch (err) {
      if (err instanceof ApiError) form.setErrors(err.fieldErrors);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  });

  return (
    <AuthShell title="Cadastrar clínica" subtitle="Crie a conta de gestão e convide os psicólogos da equipe.">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          <DemoModeAlert />
          {error && (
            <Alert color="red" variant="light" radius="md">
              {error}
            </Alert>
          )}
          <TextInput label="Nome da clínica" radius="md" {...form.getInputProps('clinicName')} />
          <TextInput label="Seu nome" radius="md" {...form.getInputProps('name')} />
          <TextInput label="E-mail" type="email" radius="md" {...form.getInputProps('email')} />
          <PasswordInput
            label="Senha"
            description="8 a 72 caracteres, com letras e números"
            autoComplete="new-password"
            radius="md"
            {...form.getInputProps('password')}
          />
          <TermsCheckbox {...form.getInputProps('acceptTerms', { type: 'checkbox' })} />
          <Button type="submit" radius="xl" size="md" fullWidth loading={loading} disabled={USE_MOCKS}>
            Cadastrar clínica
          </Button>
          <Text component={Link} to="/register" fz={13} fw={600} c="var(--psi-green)" ta="center">
            Sou paciente ou psicólogo
          </Text>
        </Stack>
      </form>
    </AuthShell>
  );
}

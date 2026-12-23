import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, PasswordInput, Stack, Text } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { AuthShell } from './AuthShell';
import { validateNewPassword } from '../components/layout/ChangePasswordModal';
import { resetPassword } from '../services/accountService';
import { errorMessage } from '../services/http';

/** O token chega no fragmento da URL (#), que o navegador não envia ao servidor. */
export function ResetPassword() {
  const token = useLocation().hash.slice(1);
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(token ? '' : 'Link incompleto. Peça um novo.');
  const form = useForm({
    initialValues: { password: '', confirm: '' },
    validate: {
      password: validateNewPassword,
      confirm: (v, values) => (v === values.password ? null : 'As senhas não conferem'),
    },
  });

  const submit = form.onSubmit(async ({ password }) => {
    setLoading(true);
    try {
      await resetPassword(token, password);
      notifications.show({ color: 'psiGreen', title: 'Senha alterada', message: 'Entre com a nova senha.' });
      navigate('/login', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  });

  return (
    <AuthShell title="Criar nova senha" subtitle="Os aparelhos conectados à sua conta serão desconectados.">
      <form onSubmit={submit} noValidate>
        <Stack gap="md">
          {error && (
            <Alert color="red" variant="light" radius="md">
              {error}{' '}
              <Text component={Link} to="/forgot-password" fz={14} fw={600} c="inherit" td="underline">
                Pedir novo link
              </Text>
            </Alert>
          )}
          <PasswordInput
            label="Nova senha"
            description="8 a 72 caracteres, com letras e números"
            autoComplete="new-password"
            radius="md"
            {...form.getInputProps('password')}
          />
          <PasswordInput
            label="Confirme a nova senha"
            autoComplete="new-password"
            radius="md"
            {...form.getInputProps('confirm')}
          />
          <Button type="submit" radius="xl" size="md" fullWidth loading={loading} disabled={!token}>
            Salvar nova senha
          </Button>
        </Stack>
      </form>
    </AuthShell>
  );
}

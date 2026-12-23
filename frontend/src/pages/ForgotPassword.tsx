import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Stack, Text, TextInput } from '@mantine/core';
import { IconMail } from '@tabler/icons-react';
import { AuthShell } from './AuthShell';
import { forgotPassword } from '../services/accountService';
import { errorMessage } from '../services/http';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      setResult({ ok: true, text: (await forgotPassword(email.trim())).message });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell title="Esqueci minha senha" subtitle="Enviaremos um link para você criar uma nova senha.">
      <form onSubmit={submit}>
        <Stack gap="md">
          {result && (
            <Alert color={result.ok ? 'psiGreen' : 'red'} variant="light" radius="md">
              {result.text}
            </Alert>
          )}
          <TextInput
            label="E-mail"
            type="email"
            required
            radius="md"
            autoComplete="email"
            leftSection={<IconMail size={16} />}
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          <Button type="submit" radius="xl" size="md" fullWidth loading={loading}>
            Enviar link
          </Button>
          <Text component={Link} to="/login" fz={13} fw={600} c="var(--psi-green)" ta="center">
            Voltar para o login
          </Text>
        </Stack>
      </form>
    </AuthShell>
  );
}

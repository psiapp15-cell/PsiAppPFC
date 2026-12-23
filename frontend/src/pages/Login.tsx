import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Button,
  Group,
  PasswordInput,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconLock, IconMail } from '@tabler/icons-react';
import { AuthShell } from './AuthShell';
import { useAuthStore } from '../stores/authStore';
import { USE_MOCKS } from '../config/runtime';
import { currentPatient, currentPsychologist } from '../mocks/data';
import { DemoModeAlert } from '../components/common/DemoModeNotice';
import { homeFor } from '../utils/home';
import { errorMessage } from '../services/http';
import type { UserRole } from '../types';

type DemoRole = Exclude<UserRole, 'clinic'>;

const DEMO_EMAIL: Record<DemoRole, string> = {
  patient: currentPatient.email,
  psychologist: currentPsychologist.email,
};

/**
 * Modo demonstração: e-mail de um usuário demo decide o perfil (camila → paciente,
 * ana → psicóloga). Outro e-mail qualquer usa o perfil escolhido no seletor.
 * Antes o seletor sempre vencia: "camila" + "Sou Psicólogo" entrava como a Dra. Ana.
 */
export function mockRoleFor(email: string, selected: DemoRole): DemoRole {
  const normalized = email.trim().toLowerCase();
  if (normalized === DEMO_EMAIL.patient) return 'patient';
  if (normalized === DEMO_EMAIL.psychologist) return 'psychologist';
  return selected;
}

export function Login() {
  const navigate = useNavigate();
  const login = useAuthStore((s) => s.login);
  const signIn = useAuthStore((s) => s.signIn);
  const [role, setRole] = useState<DemoRole>('patient');
  // Só o modo demonstração vem preenchido; com a API cada um digita a própria conta.
  const [email, setEmail] = useState(USE_MOCKS ? DEMO_EMAIL.patient : '');
  const [password, setPassword] = useState(USE_MOCKS ? '123456' : '');
  const [loading, setLoading] = useState(false);

  function changeRole(next: DemoRole) {
    setRole(next);
    // Mantém e-mail e perfil coerentes no modo demonstração.
    if (Object.values(DEMO_EMAIL).includes(email.trim().toLowerCase()) || !email) {
      setEmail(DEMO_EMAIL[next]);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Modo demonstração: login simulado, sem rede.
    if (USE_MOCKS) {
      const mockRole = mockRoleFor(email, role);
      login(mockRole);
      navigate(homeFor(mockRole));
      return;
    }

    // Modo API: o perfil (paciente ou psicólogo) vem da conta, não de um seletor.
    setLoading(true);
    try {
      const realRole = await signIn(email, password);
      navigate(homeFor(realRole));
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Não foi possível entrar',
        message: errorMessage(err, 'Verifique suas credenciais.'),
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Entrar" subtitle="Acesse sua conta para continuar.">
      <form onSubmit={handleSubmit}>
        <Stack gap="md">
          <DemoModeAlert />
          {USE_MOCKS && (
            <SegmentedControl
              fullWidth
              radius="xl"
              color="psiGreen"
              value={role}
              onChange={(v) => changeRole(v as DemoRole)}
              data={[
                { label: 'Sou Paciente', value: 'patient' },
                { label: 'Sou Psicólogo', value: 'psychologist' },
              ]}
            />
          )}
          <TextInput
            label="E-mail"
            placeholder="seu@email.com"
            radius="md"
            leftSection={<IconMail size={16} />}
            value={email}
            onChange={(e) => setEmail(e.currentTarget.value)}
          />
          <PasswordInput
            label="Senha"
            placeholder="••••••••"
            radius="md"
            leftSection={<IconLock size={16} />}
            value={password}
            onChange={(e) => setPassword(e.currentTarget.value)}
          />
          {!USE_MOCKS && (
            <Text component={Link} to="/forgot-password" fz={13} fw={600} c="var(--psi-green)" ta="right">
              Esqueci minha senha
            </Text>
          )}
          <Button type="submit" color="psiGreen" radius="xl" size="md" fullWidth loading={loading}>
            Entrar
          </Button>
          {!USE_MOCKS && (
            <Text fz={12} c="var(--psi-text-2)" ta="center">
              Paciente, psicólogo ou clínica: o perfil vem da sua conta.
            </Text>
          )}
          <Group justify="center" gap={6}>
            <Text fz={13} c="var(--psi-text-2)">
              Não tem conta?
            </Text>
            <Text component={Link} to="/register" fz={13} fw={600} c="var(--psi-green)">
              Cadastre-se
            </Text>
          </Group>
        </Stack>
      </form>
    </AuthShell>
  );
}

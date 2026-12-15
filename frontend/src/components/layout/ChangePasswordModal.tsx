import { Button, Group, Modal, PasswordInput, Stack, Text } from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { useState } from 'react';
import { changePassword } from '../../services/authService';
import { ApiError, errorMessage } from '../../services/http';

interface Props {
  opened: boolean;
  onClose: () => void;
}

/** Mesma regra do backend (RF-001): 8 a 72 caracteres, com letras e números. */
export function validateNewPassword(value: string): string | null {
  if (value.length < 8) return 'Use ao menos 8 caracteres';
  if (value.length > 72) return 'Use no máximo 72 caracteres';
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) return 'Use letras e números';
  return null;
}

export function ChangePasswordModal({ opened, onClose }: Props) {
  const [saving, setSaving] = useState(false);
  const form = useForm({
    initialValues: { currentPassword: '', newPassword: '', confirm: '' },
    validate: {
      currentPassword: (v) => (v ? null : 'Informe a senha atual'),
      newPassword: (v, values) =>
        validateNewPassword(v) ?? (v === values.currentPassword ? 'A nova senha precisa ser diferente da atual' : null),
      confirm: (v, values) => (v === values.newPassword ? null : 'As senhas não conferem'),
    },
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const submit = form.onSubmit(async ({ currentPassword, newPassword }) => {
    setSaving(true);
    try {
      const { revokedSessions } = await changePassword({ currentPassword, newPassword });
      notifications.show({
        color: 'psiGreen',
        title: 'Senha alterada',
        message:
          revokedSessions > 0
            ? `Por segurança, ${revokedSessions} outro(s) acesso(s) foram desconectados.`
            : 'Sua nova senha já está valendo.',
      });
      close();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'SENHA_ATUAL_INCORRETA') {
        form.setFieldError('currentPassword', 'Senha atual incorreta');
      } else if (err instanceof ApiError && Object.keys(err.fieldErrors).length > 0) {
        form.setErrors(err.fieldErrors);
      } else {
        notifications.show({ color: 'red', title: 'Não foi possível alterar', message: errorMessage(err) });
      }
    } finally {
      setSaving(false);
    }
  });

  return (
    <Modal opened={opened} onClose={close} title="Alterar senha" radius="lg" centered>
      <form onSubmit={submit} noValidate>
        <Stack gap="sm">
          <Text fz={13} c="var(--psi-text-2)">
            Ao trocar a senha, os outros aparelhos conectados à sua conta saem na hora.
          </Text>
          <PasswordInput label="Senha atual" autoComplete="current-password" {...form.getInputProps('currentPassword')} />
          <PasswordInput
            label="Nova senha"
            description="8 a 72 caracteres, com letras e números"
            autoComplete="new-password"
            {...form.getInputProps('newPassword')}
          />
          <PasswordInput label="Confirme a nova senha" autoComplete="new-password" {...form.getInputProps('confirm')} />
          <Group justify="flex-end" mt="sm">
            <Button variant="default" radius="xl" onClick={close} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" radius="xl" loading={saving}>
              Salvar nova senha
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

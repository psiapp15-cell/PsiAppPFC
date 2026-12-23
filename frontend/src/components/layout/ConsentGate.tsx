import { useState } from 'react';
import { Button, Group, Modal, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { acceptTerms, getAccount } from '../../services/accountService';
import { errorMessage } from '../../services/http';
import { useAuthStore } from '../../stores/authStore';
import { TermsCheckbox } from '../common/TermsCheckbox';

/** Documento novo publicado: pede o aceite antes de continuar (RNE-022). */
export function ConsentGate() {
  const qc = useQueryClient();
  const logout = useAuthStore((s) => s.logout);
  const { data } = useQuery({ queryKey: ['account'], queryFn: getAccount });
  const [checked, setChecked] = useState(false);
  const accept = useMutation({
    mutationFn: acceptTerms,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['account'] }),
    onError: (err) => notifications.show({ color: 'red', title: 'Não foi possível registrar', message: errorMessage(err) }),
  });

  return (
    <Modal
      opened={(data?.pendingDocuments.length ?? 0) > 0}
      onClose={() => undefined}
      withCloseButton={false}
      closeOnClickOutside={false}
      closeOnEscape={false}
      title="Termos atualizados"
      radius="lg"
      centered
    >
      <Stack>
        <Text fz={14}>Para continuar usando o PsiApp, leia e aceite os documentos em vigor.</Text>
        <TermsCheckbox checked={checked} onChange={(e) => setChecked(e.currentTarget.checked)} />
        <Group justify="flex-end">
          <Button variant="default" radius="xl" onClick={logout}>
            Sair
          </Button>
          <Button radius="xl" disabled={!checked} loading={accept.isPending} onClick={() => accept.mutate()}>
            Aceitar e continuar
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

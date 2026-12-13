import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import type { ReactNode } from 'react';

interface ConfirmReasonModalProps {
  opened: boolean;
  onClose: () => void;
  title: string;
  description: ReactNode;
  /** Aviso extra (ex.: cancelamento tardio). */
  warning?: ReactNode;
  confirmLabel: string;
  confirmColor?: string;
  loading?: boolean;
  /** Recebe o motivo digitado (opcional, até 500 caracteres). */
  onConfirm: (reason?: string) => void;
}

/**
 * Modal de confirmação com motivo opcional (RF-007 e RF-012: cancelar e recusar
 * pedem confirmação e aceitam motivo).
 */
export function ConfirmReasonModal({
  opened,
  onClose,
  title,
  description,
  warning,
  confirmLabel,
  confirmColor = 'red',
  loading,
  onConfirm,
}: ConfirmReasonModalProps) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (opened) setReason('');
  }, [opened]);

  return (
    <Modal opened={opened} onClose={onClose} title={title} radius="lg" centered>
      <Stack gap="sm">
        <Text fz={14}>{description}</Text>
        {warning && (
          <Alert color="yellow" variant="light" radius="md">
            {warning}
          </Alert>
        )}
        <Textarea
          label="Motivo (opcional)"
          placeholder="Conte brevemente o motivo"
          autosize
          minRows={2}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.currentTarget.value)}
        />
        <Group justify="flex-end" mt="sm">
          <Button variant="default" radius="xl" onClick={onClose}>
            Voltar
          </Button>
          <Button
            color={confirmColor}
            radius="xl"
            loading={loading}
            onClick={() => onConfirm(reason.trim() || undefined)}
          >
            {confirmLabel}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

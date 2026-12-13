import { useEffect, useState } from 'react';
import { Alert, Button, Chip, Group, Loader, Modal, Stack, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { usePsychologist } from '../../hooks/usePsychologists';
import { useRescheduleAppointment } from '../../hooks/useAppointments';
import { errorMessage } from '../../services/http';
import type { AvailableSlot, PatientAppointment } from '../../types';
import { shortDate } from '../../utils/display';

interface RescheduleModalProps {
  appointment: PatientAppointment | null;
  onClose: () => void;
}

/**
 * Reagendamento pelo paciente (RF-007, RNE-016): escolhe outro horário livre do
 * mesmo psicólogo. A consulta atual continua confirmada até o aceite do pedido.
 */
export function RescheduleModal({ appointment, onClose }: RescheduleModalProps) {
  const opened = Boolean(appointment);
  const { data: psychologist, isPending, isError } = usePsychologist(
    appointment?.psychologistId
  );
  const reschedule = useRescheduleAppointment();
  const [selected, setSelected] = useState<AvailableSlot | null>(null);

  useEffect(() => {
    if (opened) setSelected(null);
  }, [opened]);

  const slots = psychologist?.availableSlots ?? [];

  function handleConfirm() {
    if (!appointment || !selected) return;
    reschedule.mutate(
      { appointmentId: appointment.id, slot: selected },
      {
        onSuccess: () => {
          notifications.show({
            color: 'psiGreen',
            title: 'Pedido de reagendamento enviado',
            message:
              'A consulta atual continua confirmada até o psicólogo aceitar o novo horário.',
          });
          onClose();
        },
        onError: (err) =>
          notifications.show({
            color: 'red',
            title: 'Não foi possível reagendar',
            message: errorMessage(err),
          }),
      }
    );
  }

  return (
    <Modal opened={opened} onClose={onClose} title="Reagendar consulta" radius="lg" centered size="lg">
      {appointment && (
        <Stack gap="md">
          <Text fz={14}>
            Consulta atual com <b>{appointment.psychologistName}</b>: {appointment.weekday},{' '}
            {shortDate(appointment.date)} às {appointment.time}.
          </Text>

          {isPending ? (
            <Group justify="center" py="md">
              <Loader size="sm" color="psiGreen" />
            </Group>
          ) : isError ? (
            <Alert color="red" variant="light" radius="md">
              Não foi possível carregar os horários deste profissional.
            </Alert>
          ) : slots.length === 0 ? (
            <Alert color="gray" variant="light" radius="md">
              Este profissional não tem outros horários livres no momento.
            </Alert>
          ) : (
            <Group gap={10}>
              {slots.map((s) => (
                <Chip
                  key={s.id}
                  checked={selected?.id === s.id}
                  onChange={() => setSelected(s)}
                  color="psiGreen"
                  variant="outline"
                  radius="md"
                >
                  {s.weekday} {shortDate(s.date)} • {s.time}
                </Chip>
              ))}
            </Group>
          )}

          <Alert color="yellow" variant="light" radius="md">
            O novo horário fica <b>pendente</b> até o aceite. Se for recusado ou expirar, a
            consulta atual continua valendo.
          </Alert>

          <Group justify="flex-end">
            <Button variant="default" radius="xl" onClick={onClose}>
              Voltar
            </Button>
            <Button
              color="psiGreen"
              radius="xl"
              disabled={!selected}
              loading={reschedule.isPending}
              onClick={handleConfirm}
            >
              Pedir novo horário
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

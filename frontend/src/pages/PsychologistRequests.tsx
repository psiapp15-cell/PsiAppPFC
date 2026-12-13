import { useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconInbox, IconX } from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { ConfirmReasonModal } from '../components/common/ConfirmReasonModal';
import { errorMessage } from '../services/http';
import {
  useAcceptAppointment,
  usePsychologistAppointments,
  useRejectAppointment,
} from '../hooks/usePsychologistConsole';
import type { PatientAppointment } from '../types';
import { palette } from '../theme';
import { initialOf, modalityLabel, shortDate } from '../utils/display';

export function PsychologistRequests() {
  const { data, isPending, isError, refetch } = usePsychologistAppointments();
  const reject = useRejectAppointment();
  const [toReject, setToReject] = useState<PatientAppointment | null>(null);
  // Mais antigas primeiro: o horário mais próximo é o que precisa de resposta antes.
  const pending = (data?.filter((a) => a.status === 'PENDENTE') ?? []).sort((a, b) =>
    a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
  );
  const byId = new Map((data ?? []).map((a) => [a.id, a]));

  function handleReject(reason?: string) {
    if (!toReject) return;
    const target = toReject;
    reject.mutate(
      { id: target.id, reason },
      {
        onSuccess: () => {
          setToReject(null);
          notifications.show({
            color: 'gray',
            title: 'Solicitação recusada',
            message: `Consulta com ${target.patientName} recusada. O horário voltou a ficar livre e o paciente foi notificado.`,
          });
        },
        onError: (err) => {
          setToReject(null);
          notifications.show({ color: 'red', title: 'Não foi possível recusar', message: errorMessage(err) });
        },
      }
    );
  }

  return (
    <PageSkeleton
      title="Solicitações"
      subtitle="Analise os pedidos de consulta. Ao aceitar, a consulta vira CONFIRMADA; ao recusar, RECUSADA. O paciente é notificado nos dois casos."
    >
      {isError ? (
        <ErrorState
          message="Ocorreu um erro ao carregar as solicitações."
          onRetry={() => refetch()}
        />
      ) : isPending ? (
        <Stack gap="md">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} height={104} radius={22} />
          ))}
        </Stack>
      ) : pending.length === 0 ? (
        <EmptyState
          icon={IconInbox}
          title="Sem solicitações pendentes"
          description="Quando um paciente solicitar um horário, ele aparecerá aqui."
        />
      ) : (
        <Stack gap="md">
          {pending.map((a) => (
            <RequestRow
              key={a.id}
              a={a}
              original={a.originAppointmentId ? byId.get(a.originAppointmentId) : undefined}
              onReject={() => setToReject(a)}
              rejecting={reject.isPending && toReject?.id === a.id}
            />
          ))}
        </Stack>
      )}

      <ConfirmReasonModal
        opened={Boolean(toReject)}
        onClose={() => setToReject(null)}
        title="Recusar solicitação"
        description={
          toReject && (
            <>
              Recusar o pedido de <b>{toReject.patientName}</b> para {toReject.weekday},{' '}
              {shortDate(toReject.date)} às {toReject.time}?
            </>
          )
        }
        confirmLabel="Recusar"
        loading={reject.isPending}
        onConfirm={handleReject}
      />
    </PageSkeleton>
  );
}

interface RequestRowProps {
  a: PatientAppointment;
  original?: PatientAppointment;
  onReject: () => void;
  rejecting: boolean;
}

function RequestRow({ a, original, onReject, rejecting }: RequestRowProps) {
  const accept = useAcceptAppointment();
  const busy = accept.isPending || rejecting;

  function handleAccept() {
    accept.mutate(a.id, {
      onSuccess: () =>
        notifications.show({
          color: 'psiGreen',
          title: 'Solicitação aceita',
          message: original
            ? `Novo horário de ${a.patientName} confirmado; a consulta anterior foi marcada como reagendada.`
            : `Consulta com ${a.patientName} confirmada. Paciente notificado.`,
        }),
      onError: (err) =>
        notifications.show({
          color: 'red',
          title: 'Não foi possível aceitar',
          message: errorMessage(err),
        }),
    });
  }

  return (
    <Box className="psi-card" p="lg">
      <Group justify="space-between" wrap="nowrap" align="center">
        <Group gap={14} wrap="nowrap">
          <Avatar src={a.patientAvatar || null} size={52} radius="xl" color="psiGreen">
            {initialOf(a.patientName)}
          </Avatar>
          <Box>
            <Text fw={700} fz={15}>
              {a.patientName}
            </Text>
            <Text fz={13} c={palette.textSecondary}>
              {a.weekday}, {shortDate(a.date)} às {a.time} • {modalityLabel[a.modality]}
            </Text>
            <Group gap={6} mt={6}>
              <Badge variant="light" color="yellow" radius="sm">
                {a.specialty}
              </Badge>
              {a.originAppointmentId && (
                <Badge variant="light" color="violet" radius="sm">
                  Reagendamento
                </Badge>
              )}
            </Group>
            {original && (
              <Text fz={12} c={palette.textSecondary} mt={4}>
                Substitui a consulta de {original.weekday}, {shortDate(original.date)} às{' '}
                {original.time}.
              </Text>
            )}
          </Box>
        </Group>

        <Group gap={8} wrap="nowrap">
          <Button
            variant="light"
            color="red"
            radius="xl"
            leftSection={<IconX size={16} />}
            loading={rejecting}
            disabled={busy}
            onClick={onReject}
          >
            Recusar
          </Button>
          <Button
            color="psiGreen"
            radius="xl"
            leftSection={<IconCheck size={16} />}
            loading={accept.isPending}
            disabled={busy}
            onClick={handleAccept}
          >
            Aceitar
          </Button>
        </Group>
      </Group>
    </Box>
  );
}

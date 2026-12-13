import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  Skeleton,
  Stack,
  Tabs,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconCalendarOff,
  IconCalendarRepeat,
  IconMessageCircle,
  IconSearch,
} from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { ConfirmReasonModal } from '../components/common/ConfirmReasonModal';
import { RescheduleModal } from '../components/appointments/RescheduleModal';
import { useAppointments, useCancelAppointment } from '../hooks/useAppointments';
import { errorMessage } from '../services/http';
import type { AppointmentStatus, PatientAppointment } from '../types';
import { palette } from '../theme';
import { initialOf, modalityLabel, shortDate, statusMeta } from '../utils/display';

type TabKey = 'PENDENTE' | 'CONFIRMADA' | 'REALIZADA' | 'others';

export const APPOINTMENT_TAB_SLUGS = {
  PENDENTE: 'pendentes',
  CONFIRMADA: 'confirmadas',
  REALIZADA: 'realizadas',
  others: 'encerradas',
} as const;

export type AppointmentTabSlug = (typeof APPOINTMENT_TAB_SLUGS)[TabKey];

const SLUG_TO_TAB: Record<string, TabKey> = {
  pendentes: 'PENDENTE',
  confirmadas: 'CONFIRMADA',
  realizadas: 'REALIZADA',
  encerradas: 'others',
  // endereço antigo (antes da etapa 2) continua funcionando
  'recusadas-canceladas': 'others',
};

const TABS: {
  key: TabKey;
  label: string;
  match: AppointmentStatus[];
}[] = [
  { key: 'PENDENTE', label: 'Pendentes', match: ['PENDENTE'] },
  { key: 'CONFIRMADA', label: 'Confirmadas', match: ['CONFIRMADA'] },
  { key: 'REALIZADA', label: 'Realizadas', match: ['REALIZADA', 'NAO_COMPARECEU'] },
  {
    key: 'others',
    label: 'Encerradas',
    match: ['RECUSADA', 'CANCELADA', 'EXPIRADA', 'REAGENDADA'],
  },
];

/** Em modo API há o início real; no modo demonstração as datas são fictícias. */
function hasStarted(a: PatientAppointment, now = Date.now()): boolean {
  return a.scheduledAt ? new Date(a.scheduledAt).getTime() <= now : false;
}

/** Faltam menos de 24 h para uma consulta confirmada (RNE-015). */
function isLateWindow(a: PatientAppointment, now = Date.now()): boolean {
  if (a.status !== 'CONFIRMADA' || !a.scheduledAt) return false;
  return new Date(a.scheduledAt).getTime() - now < 24 * 60 * 60 * 1000;
}

export function PatientAppointments() {
  const navigate = useNavigate();
  const { status: statusSlug } = useParams<{ status?: string }>();
  const { data, isPending, isError, refetch } = useAppointments();
  const cancel = useCancelAppointment();

  const [toCancel, setToCancel] = useState<PatientAppointment | null>(null);
  const [toReschedule, setToReschedule] = useState<PatientAppointment | null>(null);

  if (statusSlug && !(statusSlug in SLUG_TO_TAB)) {
    return <Navigate to="/patient/appointments/pendentes" replace />;
  }
  const tab: TabKey = statusSlug ? SLUG_TO_TAB[statusSlug] : 'PENDENTE';

  function goToTab(next: TabKey) {
    navigate(`/patient/appointments/${APPOINTMENT_TAB_SLUGS[next]}`, { replace: true });
  }

  function handleCancel(reason?: string) {
    if (!toCancel) return;
    const target = toCancel;
    cancel.mutate(
      { id: target.id, reason },
      {
        onSuccess: (updated) => {
          setToCancel(null);
          notifications.show({
            color: 'gray',
            title: updated.lateCancellation ? 'Cancelamento tardio registrado' : 'Consulta cancelada',
            message: `Sua consulta com ${target.psychologistName} foi cancelada.`,
          });
        },
        onError: (err) => {
          setToCancel(null);
          notifications.show({
            color: 'red',
            title: 'Não foi possível cancelar',
            message: errorMessage(err),
          });
        },
      }
    );
  }

  const all = data ?? [];
  const pendingReschedules = new Set(
    all.filter((a) => a.status === 'PENDENTE' && a.originAppointmentId).map((a) => a.originAppointmentId)
  );

  return (
    <PageSkeleton
      title="Minhas consultas"
      subtitle="Acompanhe suas solicitações: pendentes, confirmadas, realizadas e encerradas."
    >
      {isError ? (
        <ErrorState message="Ocorreu um erro ao carregar suas consultas." onRetry={() => refetch()} />
      ) : isPending ? (
        <Stack gap="md">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} height={96} radius={22} />
          ))}
        </Stack>
      ) : (
        <Tabs
          value={tab}
          onChange={(v) => goToTab((v as TabKey) ?? 'PENDENTE')}
          color="psiGreen"
          radius="md"
        >
          <Tabs.List mb="lg">
            {TABS.map((t) => {
              const count = all.filter((a) => t.match.includes(a.status)).length;
              return (
                <Tabs.Tab key={t.key} value={t.key}>
                  {t.label}
                  {count > 0 && (
                    <Badge ml={8} size="sm" variant="light" color="psiGreen" radius="sm">
                      {count}
                    </Badge>
                  )}
                </Tabs.Tab>
              );
            })}
          </Tabs.List>

          {TABS.map((t) => {
            const items = all.filter((a) => t.match.includes(a.status));
            return (
              <Tabs.Panel key={t.key} value={t.key}>
                {items.length === 0 ? (
                  <EmptyState
                    icon={IconCalendarOff}
                    title="Nada por aqui"
                    description="Você não tem consultas nesta categoria."
                    action={{
                      label: 'Encontrar psicólogos',
                      icon: <IconSearch size={16} />,
                      onClick: () => navigate('/patient/search'),
                    }}
                  />
                ) : (
                  <Stack gap="md">
                    {items.map((a) => (
                      <AppointmentRow
                        key={a.id}
                        a={a}
                        rescheduleRequested={pendingReschedules.has(a.id)}
                        onCancel={() => setToCancel(a)}
                        onReschedule={() => setToReschedule(a)}
                        onMessage={
                          a.psychologistUserId
                            ? () => navigate(`/patient/messages?to=${a.psychologistUserId}`)
                            : undefined
                        }
                      />
                    ))}
                  </Stack>
                )}
              </Tabs.Panel>
            );
          })}
        </Tabs>
      )}

      <ConfirmReasonModal
        opened={Boolean(toCancel)}
        onClose={() => setToCancel(null)}
        title="Cancelar consulta"
        description={
          toCancel && (
            <>
              Cancelar a consulta com <b>{toCancel.psychologistName}</b> em {toCancel.weekday},{' '}
              {shortDate(toCancel.date)} às {toCancel.time}? O horário volta a ficar livre.
            </>
          )
        }
        warning={
          toCancel && isLateWindow(toCancel)
            ? 'Faltam menos de 24 horas: o cancelamento é aceito, mas fica registrado como tardio e o psicólogo é avisado.'
            : undefined
        }
        confirmLabel="Cancelar consulta"
        loading={cancel.isPending}
        onConfirm={handleCancel}
      />

      <RescheduleModal appointment={toReschedule} onClose={() => setToReschedule(null)} />
    </PageSkeleton>
  );
}

interface AppointmentRowProps {
  a: PatientAppointment;
  rescheduleRequested: boolean;
  onCancel: () => void;
  onReschedule: () => void;
  onMessage?: () => void;
}

function AppointmentRow({ a, rescheduleRequested, onCancel, onReschedule, onMessage }: AppointmentRowProps) {
  const meta = statusMeta[a.status];
  const active = a.status === 'PENDENTE' || a.status === 'CONFIRMADA';
  const started = hasStarted(a);
  const canCancel = active && !started;
  const canReschedule = a.status === 'CONFIRMADA' && !started && !rescheduleRequested;

  return (
    <Box className="psi-card" p="lg">
      <Group justify="space-between" wrap="nowrap" align="center">
        <Group gap={14} wrap="nowrap">
          <Avatar src={a.psychologistAvatar || null} size={52} radius="xl" color="psiGreen">
            {initialOf(a.psychologistName)}
          </Avatar>
          <Box>
            <Text fw={700} fz={15}>
              {a.psychologistName}
            </Text>
            <Text fz={13} c={palette.textSecondary}>
              {a.weekday}, {shortDate(a.date)} às {a.time} • {modalityLabel[a.modality]}
            </Text>
            <Text fz={12} c={palette.textSecondary}>
              {a.specialty}
            </Text>
            <Group gap={6} mt={4}>
              {a.originAppointmentId && a.status === 'PENDENTE' && (
                <Badge variant="light" color="violet" radius="sm" size="sm">
                  Pedido de reagendamento
                </Badge>
              )}
              {rescheduleRequested && (
                <Badge variant="light" color="violet" radius="sm" size="sm">
                  Reagendamento solicitado
                </Badge>
              )}
              {a.lateCancellation && (
                <Badge variant="light" color="orange" radius="sm" size="sm">
                  Cancelamento tardio
                </Badge>
              )}
            </Group>
            {a.statusReason && !active && (
              <Text fz={12} c={palette.textSecondary} mt={4}>
                Motivo: {a.statusReason}
              </Text>
            )}
          </Box>
        </Group>

        <Stack gap={8} align="flex-end">
          <Badge color={meta.color} variant="light" radius="sm" size="lg">
            {meta.label}
          </Badge>
          <Group gap={4} wrap="nowrap">
            {onMessage && (
              <Button
                size="xs"
                variant="subtle"
                color="psiGreen"
                radius="xl"
                leftSection={<IconMessageCircle size={14} />}
                onClick={onMessage}
              >
                Mensagem
              </Button>
            )}
            {canReschedule && (
              <Button
                size="xs"
                variant="subtle"
                color="violet"
                radius="xl"
                leftSection={<IconCalendarRepeat size={14} />}
                onClick={onReschedule}
              >
                Reagendar
              </Button>
            )}
            {canCancel && (
              <Button size="xs" variant="subtle" color="red" radius="xl" onClick={onCancel}>
                Cancelar
              </Button>
            )}
          </Group>
        </Stack>
      </Group>
    </Box>
  );
}

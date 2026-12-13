import { useMemo, useState } from 'react';
import {
  Avatar,
  Badge,
  Box,
  Button,
  Group,
  SegmentedControl,
  Skeleton,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCalendarOff, IconCheck, IconUserOff } from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { ConfirmReasonModal } from '../components/common/ConfirmReasonModal';
import {
  usePsychologistAppointments,
  usePsychologistCancel,
  useRegisterOutcome,
} from '../hooks/usePsychologistConsole';
import { errorMessage } from '../services/http';
import type { AppointmentOutcome } from '../services/appointmentService';
import type { AppointmentStatus, PatientAppointment } from '../types';
import { palette } from '../theme';
import { initialOf, modalityLabel, shortDate, statusMeta } from '../utils/display';
import { USE_MOCKS } from '../config/runtime';

type Filter = 'all' | 'PENDENTE' | 'CONFIRMADA' | 'REALIZADA' | 'closed';

const FILTER_MATCH: Record<Exclude<Filter, 'all'>, AppointmentStatus[]> = {
  PENDENTE: ['PENDENTE'],
  CONFIRMADA: ['CONFIRMADA'],
  REALIZADA: ['REALIZADA', 'NAO_COMPARECEU'],
  closed: ['RECUSADA', 'CANCELADA', 'EXPIRADA', 'REAGENDADA'],
};

/** Início da consulta: `scheduledAt` (API) ou data + hora em São Paulo (modo demonstração). */
function startOf(a: PatientAppointment): number {
  return new Date(a.scheduledAt ?? `${a.date}T${a.time}:00-03:00`).getTime();
}

export function PsychologistSchedule() {
  const { data, isPending, isError, refetch } = usePsychologistAppointments();
  const [filter, setFilter] = useState<Filter>('all');
  const cancel = usePsychologistCancel();
  const [toCancel, setToCancel] = useState<PatientAppointment | null>(null);

  const filtered = useMemo(() => {
    const items = data ?? [];
    const visible = filter === 'all' ? items : items.filter((a) => FILTER_MATCH[filter].includes(a.status));
    return [...visible].sort((a, b) =>
      a.date === b.date ? a.time.localeCompare(b.time) : a.date.localeCompare(b.date)
    );
  }, [data, filter]);

  // agrupa por data
  const groups = useMemo(() => {
    const map = new Map<string, PatientAppointment[]>();
    filtered.forEach((a) => {
      const list = map.get(a.date) ?? [];
      list.push(a);
      map.set(a.date, list);
    });
    return Array.from(map.entries());
  }, [filtered]);

  function handleCancel(reason?: string) {
    if (!toCancel) return;
    const target = toCancel;
    cancel.mutate(
      { id: target.id, reason },
      {
        onSuccess: () => {
          setToCancel(null);
          notifications.show({
            color: 'gray',
            title: 'Consulta cancelada',
            message: `${target.patientName} foi notificado(a) e o horário voltou a ficar livre.`,
          });
        },
        onError: (err) => {
          setToCancel(null);
          notifications.show({ color: 'red', title: 'Não foi possível cancelar', message: errorMessage(err) });
        },
      }
    );
  }

  return (
    <PageSkeleton
      title="Minha agenda"
      subtitle={
        USE_MOCKS
          ? 'Suas consultas organizadas por data, com status visual. Dados simulados.'
          : 'Suas consultas organizadas por data. Depois do horário, registre se a consulta foi realizada ou se o paciente faltou.'
      }
    >
      <SegmentedControl
        value={filter}
        onChange={(v) => setFilter(v as Filter)}
        data={[
          { label: 'Todas', value: 'all' },
          { label: 'Pendentes', value: 'PENDENTE' },
          { label: 'Confirmadas', value: 'CONFIRMADA' },
          { label: 'Realizadas', value: 'REALIZADA' },
          { label: 'Encerradas', value: 'closed' },
        ]}
      />

      {isError ? (
        <ErrorState message="Ocorreu um erro ao carregar a agenda." onRetry={() => refetch()} />
      ) : isPending ? (
        <Stack gap="md">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} height={88} radius={22} />
          ))}
        </Stack>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={IconCalendarOff}
          title="Nada na agenda"
          description="Não há consultas nesta categoria."
        />
      ) : (
        <Stack gap="xl">
          {groups.map(([date, items]) => (
            <Box key={date}>
              <Text fw={700} fz={14} c={palette.textSecondary} mb="sm">
                {items[0].weekday}, {shortDate(date)}
              </Text>
              <Stack gap="sm">
                {items.map((a) => (
                  <ScheduleRow key={a.id} a={a} onCancel={() => setToCancel(a)} />
                ))}
              </Stack>
            </Box>
          ))}
        </Stack>
      )}

      <ConfirmReasonModal
        opened={Boolean(toCancel)}
        onClose={() => setToCancel(null)}
        title="Cancelar consulta"
        description={
          toCancel && (
            <>
              Cancelar a consulta de <b>{toCancel.patientName}</b> em {toCancel.weekday},{' '}
              {shortDate(toCancel.date)} às {toCancel.time}? O paciente será notificado.
            </>
          )
        }
        confirmLabel="Cancelar consulta"
        loading={cancel.isPending}
        onConfirm={handleCancel}
      />
    </PageSkeleton>
  );
}

function ScheduleRow({ a, onCancel }: { a: PatientAppointment; onCancel: () => void }) {
  const meta = statusMeta[a.status];
  const outcome = useRegisterOutcome();
  const started = startOf(a) <= Date.now();
  const confirmed = a.status === 'CONFIRMADA';

  function register(value: AppointmentOutcome) {
    outcome.mutate(
      { id: a.id, outcome: value },
      {
        onSuccess: () =>
          notifications.show({
            color: value === 'REALIZADA' ? 'psiGreen' : 'gray',
            title: value === 'REALIZADA' ? 'Consulta realizada' : 'Falta registrada',
            message: `Desfecho da consulta de ${a.patientName} registrado.`,
          }),
        onError: (err) =>
          notifications.show({ color: 'red', title: 'Não foi possível registrar', message: errorMessage(err) }),
      }
    );
  }

  return (
    <Group
      justify="space-between"
      wrap="nowrap"
      className="psi-card"
      p="md"
      style={{ borderLeft: `4px solid ${meta.bar}` }}
    >
      <Group gap={14} wrap="nowrap">
        <Text fw={800} fz={16} w={56}>
          {a.time}
        </Text>
        <Avatar src={a.patientAvatar || null} size={44} radius="xl" color="psiGreen">
          {initialOf(a.patientName)}
        </Avatar>
        <Box>
          <Text fw={700} fz={14}>
            {a.patientName}
          </Text>
          <Text fz={12} c={palette.textSecondary}>
            {a.specialty} • {modalityLabel[a.modality]}
          </Text>
          {a.lateCancellation && (
            <Badge mt={4} variant="light" color="orange" radius="sm" size="sm">
              Cancelamento tardio
            </Badge>
          )}
        </Box>
      </Group>
      <Group gap={8} wrap="nowrap">
        {confirmed && started && (
          <>
            <Button
              size="xs"
              radius="xl"
              color="psiGreen"
              variant="light"
              leftSection={<IconCheck size={14} />}
              loading={outcome.isPending && outcome.variables?.outcome === 'REALIZADA'}
              disabled={outcome.isPending}
              onClick={() => register('REALIZADA')}
            >
              Realizada
            </Button>
            <Button
              size="xs"
              radius="xl"
              color="red"
              variant="subtle"
              leftSection={<IconUserOff size={14} />}
              loading={outcome.isPending && outcome.variables?.outcome === 'NAO_COMPARECEU'}
              disabled={outcome.isPending}
              onClick={() => register('NAO_COMPARECEU')}
            >
              Não compareceu
            </Button>
          </>
        )}
        {confirmed && !started && (
          <Button size="xs" radius="xl" color="red" variant="subtle" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Badge color={meta.color} variant="light" radius="sm" size="lg">
          {meta.label}
        </Badge>
      </Group>
    </Group>
  );
}

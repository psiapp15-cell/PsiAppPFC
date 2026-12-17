import { useNavigate } from 'react-router-dom';
import { Avatar, Badge, Box, Button, Group, Skeleton, Stack, Text } from '@mantine/core';
import { IconCalendar, IconClock, IconMessage, IconSearch } from '@tabler/icons-react';
import { nextAppointment } from '../../mocks/data';
import { palette } from '../../theme';
import { USE_MOCKS } from '../../config/runtime';
import { useAppointments } from '../../hooks/useAppointments';
import { initialOf, modalityLabel, shortDate, statusMeta } from '../../utils/display';
import type { PatientAppointment } from '../../types';

/** Próxima consulta confirmada (ou, na falta dela, a próxima pendente) vinda da API. */
function pickNext(list: PatientAppointment[], now = Date.now()): PatientAppointment | undefined {
  const future = list
    .filter((a) => (a.status === 'CONFIRMADA' || a.status === 'PENDENTE') && a.scheduledAt)
    .filter((a) => new Date(a.scheduledAt as string).getTime() > now)
    .sort((a, b) => (a.scheduledAt as string).localeCompare(b.scheduledAt as string));
  return future.find((a) => a.status === 'CONFIRMADA') ?? future[0];
}

export function AppointmentCard() {
  return USE_MOCKS ? <MockAppointmentCard /> : <ApiAppointmentCard />;
}

function ApiAppointmentCard() {
  const navigate = useNavigate();
  const { data, isPending } = useAppointments();
  const appt = data ? pickNext(data) : undefined;

  if (isPending) return <Skeleton height="100%" mih={260} radius={22} />;

  if (!appt) {
    return (
      <Box className="psi-card" p="lg" h="100%">
        <Text fw={700} fz={16} mb="lg">
          Próxima consulta
        </Text>
        <Stack align="center" gap={8} py="lg">
          <Text fz={13} c={palette.textSecondary} ta="center">
            Você não tem consultas agendadas.
          </Text>
          <Button
            variant="light"
            color="psiGreen"
            radius="xl"
            leftSection={<IconSearch size={16} />}
            onClick={() => navigate('/patient/search')}
          >
            Encontrar psicólogos
          </Button>
        </Stack>
      </Box>
    );
  }

  const meta = statusMeta[appt.status];
  return (
    <Box className="psi-card" p="lg" h="100%">
      <Group justify="space-between" mb="lg">
        <Text fw={700} fz={16}>
          Próxima consulta
        </Text>
        <Badge color={meta.color} variant="light" radius="sm" size="lg">
          {meta.label}
        </Badge>
      </Group>

      <Group gap={14} mb="lg" wrap="nowrap">
        <Avatar size={56} radius="xl" color="psiGreen">
          {initialOf(appt.psychologistName)}
        </Avatar>
        <Box>
          <Text fw={700} fz={16}>
            {appt.psychologistName}
          </Text>
          <Text fz={13} c={palette.textSecondary}>
            {appt.specialty} • {modalityLabel[appt.modality]}
          </Text>
        </Box>
      </Group>

      <Group gap={20} mb="xl">
        <Group gap={8}>
          <IconCalendar size={18} color={palette.green} />
          <Text fz={14} fw={500}>
            {appt.weekday}, {shortDate(appt.date)}
          </Text>
        </Group>
        <Group gap={8}>
          <IconClock size={18} color={palette.green} />
          <Text fz={14} fw={500}>
            {appt.time}
          </Text>
        </Group>
      </Group>

      <Button
        variant="default"
        radius="xl"
        size="md"
        fullWidth
        onClick={() =>
          navigate(`/patient/appointments/${appt.status === 'CONFIRMADA' ? 'confirmadas' : 'pendentes'}`)
        }
      >
        Ver detalhes
      </Button>
    </Box>
  );
}

function MockAppointmentCard() {
  const navigate = useNavigate();
  const appt = nextAppointment;

  return (
    <Box className="psi-card" p="lg" h="100%">
      <Group justify="space-between" mb="lg">
        <Text fw={700} fz={16}>
          Próxima consulta
        </Text>
        <Badge color="psiGreen" variant="light" radius="sm" size="lg">
          {appt.modality}
        </Badge>
      </Group>

      <Group gap={14} mb="lg" wrap="nowrap">
        <Avatar src={appt.psychologist.avatar} size={56} radius="xl" />
        <Box>
          <Text fw={700} fz={16}>
            {appt.psychologist.name}
          </Text>
          <Text fz={13} c={palette.textSecondary}>
            {appt.psychologist.approach}
          </Text>
        </Box>
      </Group>

      <Group gap={20} mb="xl">
        <Group gap={8}>
          <IconCalendar size={18} color={palette.green} />
          <Text fz={14} fw={500}>
            {appt.date}
          </Text>
        </Group>
        <Group gap={8}>
          <IconClock size={18} color={palette.green} />
          <Text fz={14} fw={500}>
            {appt.time}
          </Text>
        </Group>
      </Group>

      <Group grow gap={12}>
        <Button
          variant="default"
          radius="xl"
          size="md"
          onClick={() => navigate('/patient/appointments/confirmadas')}
        >
          Ver detalhes
        </Button>
        <Button
          radius="xl"
          size="md"
          color="psiGreen"
          leftSection={<IconMessage size={18} />}
          onClick={() => navigate('/patient/messages')}
        >
          Mensagem
        </Button>
      </Group>
    </Box>
  );
}

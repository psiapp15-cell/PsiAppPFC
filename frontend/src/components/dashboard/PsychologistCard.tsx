import { useNavigate } from 'react-router-dom';
import { Avatar, Box, Button, Group, Skeleton, Stack, Text, UnstyledButton } from '@mantine/core';
import {
  IconCalendarEvent,
  IconMapPin,
  IconMessage,
  IconSearch,
  IconStarFilled,
  IconUser,
} from '@tabler/icons-react';
import { psychologist } from '../../mocks/data';
import { USE_MOCKS } from '../../config/runtime';
import { useAppointments } from '../../hooks/useAppointments';
import { initialOf, modalityLabel } from '../../utils/display';
import type { PatientAppointment } from '../../types';
import classes from './PsychologistCard.module.css';

/** Psicólogo da consulta mais recente que chegou a ser aceita. */
function pickCurrent(list: PatientAppointment[]): PatientAppointment | undefined {
  const accepted = list.filter((a) => a.status === 'CONFIRMADA' || a.status === 'REALIZADA');
  return [...accepted].sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))[0];
}

interface ActionsProps {
  messageTo: string;
  profileTo: string;
}

function Actions({ messageTo, profileTo }: ActionsProps) {
  const navigate = useNavigate();
  return (
    <Group grow gap={10}>
      <UnstyledButton className={classes.action} onClick={() => navigate(messageTo)}>
        <IconMessage size={20} />
        <Text fz={11}>Enviar mensagem</Text>
      </UnstyledButton>
      <UnstyledButton className={classes.action} onClick={() => navigate(profileTo)}>
        <IconUser size={20} />
        <Text fz={11}>Ver perfil</Text>
      </UnstyledButton>
      <UnstyledButton className={classes.action} onClick={() => navigate('/patient/appointments')}>
        <IconCalendarEvent size={20} />
        <Text fz={11}>Minhas consultas</Text>
      </UnstyledButton>
    </Group>
  );
}

export function PsychologistCard() {
  return USE_MOCKS ? <MockPsychologistCard /> : <ApiPsychologistCard />;
}

function ApiPsychologistCard() {
  const navigate = useNavigate();
  const { data, isPending } = useAppointments();
  const current = data ? pickCurrent(data) : undefined;

  if (isPending) return <Skeleton height={260} radius={22} />;

  if (!current) {
    return (
      <Box className={classes.card}>
        <Text fw={700} fz={16} c="rgba(255,255,255,0.92)" mb="sm">
          Meu psicólogo
        </Text>
        <Text fz={13} c="rgba(255,255,255,0.85)" mb="lg">
          Quando um psicólogo aceitar sua consulta, ele aparece aqui.
        </Text>
        <Button
          variant="white"
          color="psiGreen"
          radius="xl"
          leftSection={<IconSearch size={16} />}
          onClick={() => navigate('/patient/search')}
        >
          Encontrar psicólogos
        </Button>
      </Box>
    );
  }

  const messageTo = current.psychologistUserId
    ? `/patient/messages?to=${encodeURIComponent(current.psychologistUserId)}`
    : '/patient/messages';

  return (
    <Box className={classes.card}>
      <Text fw={700} fz={16} c="rgba(255,255,255,0.92)" mb="md">
        Meu psicólogo
      </Text>

      <Group gap={16} wrap="nowrap" mb="lg">
        <Avatar src={current.psychologistAvatar || null} size={72} radius="xl" className={classes.avatar}>
          {initialOf(current.psychologistName)}
        </Avatar>
        <Box>
          <Text fw={700} fz={20} c="#fff">
            {current.psychologistName}
          </Text>
          <Text fz={13} c="rgba(255,255,255,0.78)">
            {current.specialty} • {modalityLabel[current.modality]}
          </Text>
        </Box>
      </Group>

      <Actions
        messageTo={messageTo}
        profileTo={`/patient/psychologist/${encodeURIComponent(current.psychologistId)}`}
      />
    </Box>
  );
}

function MockPsychologistCard() {
  const p = psychologist;

  return (
    <Box className={classes.card}>
      <Text fw={700} fz={16} c="rgba(255,255,255,0.92)" mb="md">
        Meu psicólogo
      </Text>

      <Group gap={16} wrap="nowrap" mb="lg">
        <Avatar src={p.avatar} size={72} radius="xl" className={classes.avatar} />
        <Box>
          <Text fw={700} fz={20} c="#fff">
            {p.name}
          </Text>
          <Text fz={13} c="rgba(255,255,255,0.78)">
            {p.crp}
          </Text>
        </Box>
      </Group>

      <Stack gap={10} mb="xl">
        <Group gap={8}>
          <IconStarFilled size={16} color="#F2C84B" />
          <Text fz={13} c="rgba(255,255,255,0.9)">
            {p.rating.toFixed(1).replace('.', ',')} ({p.reviews} avaliações)
          </Text>
        </Group>
        <Group gap={8}>
          <Box className={classes.dot} />
          <Text fz={13} c="rgba(255,255,255,0.9)">
            TCC • {modalityLabel[p.modality]}
          </Text>
        </Group>
        <Group gap={8}>
          <IconMapPin size={16} color="rgba(255,255,255,0.85)" />
          <Text fz={13} c="rgba(255,255,255,0.9)">
            {p.location}
          </Text>
        </Group>
      </Stack>

      <Actions messageTo="/patient/messages" profileTo={`/patient/psychologist/${p.id}`} />
    </Box>
  );
}

import { useNavigate } from 'react-router-dom';
import { Avatar, Badge, Box, Group, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconLungs } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { USE_MOCKS } from '../../config/runtime';
import { recentHistory, psychologist } from '../../mocks/data';
import { listHistory } from '../../services/accountService';
import { palette } from '../../theme';
import { initialOf, shortDate, statusMeta } from '../../utils/display';

interface Row {
  id: string;
  title: string;
  date: string;
  status: string;
  color: string;
  /** null = exercício (só no modo demonstração). */
  person: { avatar: string | null; initial: string } | null;
}

const demoRows: Row[] = recentHistory.map((item) => ({
  id: item.id,
  title: item.kind === 'appointment' ? `${item.title} ${item.subtitle}` : item.title,
  date: item.date,
  status: item.status,
  color: item.kind === 'appointment' ? 'psiGreen' : 'psiTeal',
  person: item.kind === 'appointment' ? { avatar: psychologist.avatar, initial: '' } : null,
}));

/** Últimas consultas encerradas (RF-008). */
export function RecentHistoryCard() {
  const navigate = useNavigate();
  const { data } = useQuery({
    queryKey: ['history', 'recent'],
    queryFn: () => listHistory({ status: '', from: '', to: '', patientId: '' }, 1),
    enabled: !USE_MOCKS,
  });
  const rows: Row[] = USE_MOCKS
    ? demoRows
    : (data?.items ?? []).slice(0, 3).map((a) => ({
        id: a.id,
        title: `Consulta com ${a.psychologistName}`,
        date: `${shortDate(a.date)} às ${a.time}`,
        status: statusMeta[a.status].label,
        color: statusMeta[a.status].color,
        person: { avatar: null, initial: initialOf(a.psychologistName) },
      }));

  return (
    <Box className="psi-card" p="lg" h="100%">
      <Group justify="space-between" mb="md">
        <Text fw={700} fz={16}>
          Histórico Recente
        </Text>
        <UnstyledButton onClick={() => navigate('/patient/history')}>
          <Group gap={2}>
            <Text fz={12} fw={500} c={palette.green}>
              Ver tudo
            </Text>
            <IconChevronRight size={14} color={palette.green} />
          </Group>
        </UnstyledButton>
      </Group>

      <Stack gap={14}>
        {rows.length === 0 && (
          <Text fz={13} c={palette.textSecondary}>
            Suas consultas encerradas aparecem aqui.
          </Text>
        )}
        {rows.map((item) => (
          <Group key={item.id} justify="space-between" wrap="nowrap">
            <Group gap={12} wrap="nowrap">
              {item.person ? (
                <Avatar src={item.person.avatar} size={40} radius="xl" color="psiGreen">
                  {item.person.initial}
                </Avatar>
              ) : (
                <ThemeIcon size={40} radius="xl" variant="light" color="psiTeal">
                  <IconLungs size={20} stroke={1.8} />
                </ThemeIcon>
              )}
              <Box>
                <Text fz={13.5} fw={600} lh={1.25}>
                  {item.title}
                </Text>
                <Text fz={12} c={palette.textSecondary}>
                  {item.date}
                </Text>
              </Box>
            </Group>
            <Badge radius="sm" variant="light" color={item.color}>
              {item.status}
            </Badge>
          </Group>
        ))}
      </Stack>
    </Box>
  );
}

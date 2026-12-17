import { useNavigate } from 'react-router-dom';
import { Box, Button, Grid, Group, SimpleGrid, Stack, Text } from '@mantine/core';
import { IconCalendarPlus, IconCalendar, IconSearch } from '@tabler/icons-react';
import { ActionIcon } from '@mantine/core';
import { MoodSelector } from '../components/dashboard/MoodSelector';
import { AppointmentCard } from '../components/dashboard/AppointmentCard';
import { WellnessChartCard } from '../components/dashboard/WellnessChartCard';
import { PsychologistCard } from '../components/dashboard/PsychologistCard';
import { QuickAccessCard } from '../components/dashboard/QuickAccessCard';
import { SelfCareJourneyCard } from '../components/dashboard/SelfCareJourneyCard';
import { GoalsCard } from '../components/dashboard/GoalsCard';
import { RecentHistoryCard } from '../components/dashboard/RecentHistoryCard';
import { FindPsychologistBanner } from '../components/dashboard/FindPsychologistBanner';
import { SupportBar } from '../components/dashboard/SupportBar';
import { useAuthStore } from '../stores/authStore';
import { palette } from '../theme';

/** Ex.: "Qua. 16 Dez" (data de hoje, no fuso do navegador). */
function todayLabel(d = new Date()): string {
  const weekday = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
  const month = d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return `${cap(weekday)}. ${d.getDate()} ${cap(month)}`;
}

export function PatientDashboard() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const firstName = user?.name.split(' ')[0] ?? 'Camila';

  return (
    <Stack gap="xl">
          {/* Cabeçalho de saudação */}
      <Group justify="space-between" align="flex-start" wrap="wrap">
        <Box>
          <Text fz={34} fw={800} lh={1.1}>
            Olá, <Text span c={palette.green} inherit>{firstName}</Text>
          </Text>
          <Text fz={15} c={palette.textSecondary} mt={4}>
            Como você está se sentindo hoje?
          </Text>
        </Box>

        <Group gap={12}>
          <Button
            color="psiGreen"
            radius="xl"
            size="md"
            leftSection={<IconCalendarPlus size={18} />}
            onClick={() => navigate('/patient/search')}
          >
            Agendar nova consulta
          </Button>
          <Group
            gap={8}
            px={16}
            h={44}
            style={{
              background: palette.card,
              border: `1px solid ${palette.border}`,
              borderRadius: 999,
            }}
          >
            <IconCalendar size={18} color={palette.green} />
            <Text fz={14} fw={500}>
              {todayLabel()}
            </Text>
          </Group>
          <ActionIcon
            variant="default"
            radius="xl"
            size={44}
            aria-label="Buscar psicólogos"
            onClick={() => navigate('/patient/search')}
          >
            <IconSearch size={18} />
          </ActionIcon>
        </Group>
      </Group>

      <MoodSelector />

      {/* Grade superior */}
      <Grid gutter="lg" align="stretch">
        <Grid.Col span={{ base: 12, md: 6, lg: 3 }}>
          <AppointmentCard />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6, lg: 5 }}>
          <WellnessChartCard />
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Stack gap="lg">
            <PsychologistCard />
            <QuickAccessCard />
          </Stack>
        </Grid.Col>
      </Grid>

      {/* Grade inferior */}
      <Grid gutter="lg" align="stretch">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="lg" h="100%">
            <SelfCareJourneyCard />
            <GoalsCard />
            <RecentHistoryCard />
          </SimpleGrid>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <FindPsychologistBanner />
        </Grid.Col>
      </Grid>

      <SupportBar />
    </Stack>
  );
}

import { Alert, Box, SimpleGrid, Skeleton, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { getDashboardSummary } from '../../services/accountService';
import { palette } from '../../theme';
import { ErrorState } from '../common/ErrorState';

/** null = sem dados no período; mostrar 0% daria a impressão de um resultado ruim. */
export function formatIndicator(value: number | null, unit: '%' | 'h'): string {
  if (value === null) return 'Sem dados';
  return unit === '%' ? `${value}%` : `${String(value).replace('.', ',')} h`;
}

/** Agenda do dia e indicadores dos últimos 30 dias (RF-018), calculados na API. */
export function IndicatorsCard() {
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['psy-dashboard'], queryFn: getDashboardSummary });
  if (isError) return <ErrorState message="Não foi possível carregar os indicadores." onRetry={() => refetch()} />;
  if (isPending) return <Skeleton height={150} radius={22} />;
  const { indicators: i } = data;
  const items = [
    ['Consultas hoje', String(data.today)],
    ['Próximos 7 dias', String(data.next7Days)],
    ['Comparecimento', formatIndicator(i.attendanceRate, '%')],
    ['Cancelamento', formatIndicator(i.cancellationRate, '%')],
    ['Tempo médio de resposta', formatIndicator(i.averageResponseHours, 'h')],
    ['Ocupação da agenda', formatIndicator(i.occupancyRate, '%')],
  ];
  return (
    <Box className="psi-card" p="lg">
      <Text fw={700} fz={17}>
        Indicadores
      </Text>
      <Text fz={13} c={palette.textSecondary} mb="md">
        Percentuais e tempo de resposta dos últimos {i.periodDays} dias.
      </Text>
      {data.withoutOutcome > 0 && (
        <Alert color="yellow" variant="light" radius="md" mb="md">
          {data.withoutOutcome === 1
            ? '1 consulta já passou e está sem desfecho. Registre na Agenda.'
            : `${data.withoutOutcome} consultas já passaram e estão sem desfecho. Registre na Agenda.`}
        </Alert>
      )}
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 6 }}>
        {items.map(([label, value]) => (
          <Box key={label}>
            <Text fw={800} fz={value === 'Sem dados' ? 16 : 24} lh="32px">
              {value}
            </Text>
            <Text fz={12} c={palette.textSecondary}>
              {label}
            </Text>
          </Box>
        ))}
      </SimpleGrid>
    </Box>
  );
}

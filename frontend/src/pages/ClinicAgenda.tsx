import { useState } from 'react';
import { Badge, Box, Group, Select, Skeleton, Table, TextInput } from '@mantine/core';
import { IconCalendarOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { getAgenda } from '../services/clinicService';
import { mapModality } from '../services/mappers/common';
import { modalityLabel, statusMeta } from '../utils/display';
import { shortDateTime } from '../utils/datetime';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

/** Agenda consolidada da clínica (RF-023). Não mostra observações nem prontuário. */
export function ClinicAgenda() {
  const [from, setFrom] = useState(today);
  const [days, setDays] = useState('14');
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['clinic-agenda', from, days],
    queryFn: () => getAgenda(from, Number(days)),
    enabled: Boolean(from),
  });
  return (
    <PageSkeleton title="Agenda da clínica" subtitle="Consultas de todos os profissionais.">
      <Group className="psi-card" p="lg">
        <TextInput label="A partir de" type="date" radius="md" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <Select
          label="Período"
          radius="md"
          allowDeselect={false}
          data={[
            { value: '7', label: '7 dias' },
            { value: '14', label: '14 dias' },
            { value: '30', label: '30 dias' },
          ]}
          value={days}
          onChange={(v) => setDays(v ?? '14')}
        />
      </Group>
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isPending ? (
        <Skeleton height={240} radius={22} />
      ) : data.length === 0 ? (
        <EmptyState icon={IconCalendarOff} title="Nenhuma consulta no período" />
      ) : (
        <Box className="psi-card" p="md">
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Data</Table.Th>
                  <Table.Th>Profissional</Table.Th>
                  <Table.Th>Paciente</Table.Th>
                  <Table.Th>Modalidade</Table.Th>
                  <Table.Th>Situação</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.map((a) => (
                  <Table.Tr key={a.id}>
                    <Table.Td>{shortDateTime(a.scheduledAt)}</Table.Td>
                    <Table.Td>{a.psychologist.user.name}</Table.Td>
                    <Table.Td>{a.patient.user.name}</Table.Td>
                    <Table.Td>{modalityLabel[mapModality(a.availability?.modality)]}</Table.Td>
                    <Table.Td>
                      <Badge color={statusMeta[a.status].color} variant="light" radius="sm">
                        {statusMeta[a.status].label}
                      </Badge>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Box>
      )}
    </PageSkeleton>
  );
}

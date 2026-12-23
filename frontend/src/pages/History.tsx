import { useState } from 'react';
import { Badge, Box, Button, Group, Pagination, Select, Skeleton, Stack, Table, Text, TextInput } from '@mantine/core';
import { IconCalendarOff } from '@tabler/icons-react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import {
  HISTORY_PAGE_SIZE,
  HISTORY_STATUSES,
  listHistory,
  type HistoryFilters,
} from '../services/accountService';
import { usePsychologistAppointments } from '../hooks/usePsychologistConsole';
import { modalityLabel, statusMeta } from '../utils/display';

const EMPTY: HistoryFilters = { status: '', from: '', to: '', patientId: '' };

/** Histórico de consultas encerradas (RF-008), para paciente e psicólogo. */
export function History({ audience }: { audience: 'patient' | 'psychologist' }) {
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['history', audience, filters, page],
    queryFn: () => listHistory(filters, page),
    placeholderData: keepPreviousData,
  });
  const set = (patch: Partial<HistoryFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const pages = Math.ceil((data?.total ?? 0) / HISTORY_PAGE_SIZE);

  return (
    <PageSkeleton title="Histórico" subtitle="Consultas já encerradas, da mais recente para a mais antiga.">
      <Group className="psi-card" p="lg" align="flex-end">
        <Select
          label="Situação"
          placeholder="Todas"
          clearable
          radius="md"
          data={HISTORY_STATUSES.map((s) => ({ value: s, label: statusMeta[s].label }))}
          value={filters.status || null}
          onChange={(v) => set({ status: v ?? '' })}
        />
        <TextInput label="De" type="date" radius="md" value={filters.from} onChange={(e) => set({ from: e.currentTarget.value })} />
        <TextInput label="Até" type="date" radius="md" value={filters.to} onChange={(e) => set({ to: e.currentTarget.value })} />
        {audience === 'psychologist' && (
          <PatientFilter value={filters.patientId} onChange={(patientId) => set({ patientId })} />
        )}
        <Button variant="default" radius="md" onClick={() => set(EMPTY)}>
          Limpar filtros
        </Button>
      </Group>
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isPending ? (
        <Skeleton height={240} radius={22} />
      ) : data.items.length === 0 ? (
        <EmptyState icon={IconCalendarOff} title="Nenhuma consulta encontrada" />
      ) : (
        <Stack>
          <Box className="psi-card" p="md">
            <Table.ScrollContainer minWidth={560}>
              <Table verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Data</Table.Th>
                    <Table.Th>{audience === 'patient' ? 'Profissional' : 'Paciente'}</Table.Th>
                    <Table.Th>Modalidade</Table.Th>
                    <Table.Th>Situação</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.items.map((a) => (
                    <Table.Tr key={a.id}>
                      <Table.Td>
                        {a.date.split('-').reverse().join('/')} às {a.time}
                      </Table.Td>
                      <Table.Td>{audience === 'patient' ? a.psychologistName : a.patientName}</Table.Td>
                      <Table.Td>{modalityLabel[a.modality]}</Table.Td>
                      <Table.Td>
                        <Badge color={statusMeta[a.status].color} variant="light" radius="sm">
                          {statusMeta[a.status].label}
                        </Badge>
                        {a.statusReason && (
                          <Text fz={12} c="var(--psi-text-2)">
                            {a.statusReason}
                          </Text>
                        )}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Box>
          {pages > 1 && <Pagination value={page} onChange={setPage} total={pages} radius="xl" mx="auto" />}
        </Stack>
      )}
    </PageSkeleton>
  );
}

function PatientFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { data } = usePsychologistAppointments();
  const names = new Map((data ?? []).filter((a) => a.patientId).map((a) => [a.patientId!, a.patientName]));
  return (
    <Select
      label="Paciente"
      placeholder="Todos"
      clearable
      searchable
      radius="md"
      data={[...names].map(([id, label]) => ({ value: id, label }))}
      value={value || null}
      onChange={(v) => onChange(v ?? '')}
    />
  );
}

import { useState } from 'react';
import { Box, Button, Group, Pagination, Select, Skeleton, Stack, Table, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconListSearch } from '@tabler/icons-react';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { EmptyState } from '../components/common/EmptyState';
import { ErrorState } from '../components/common/ErrorState';
import { exportAudit, getAudit, type AuditFilters } from '../services/clinicService';
import { errorMessage } from '../services/http';
import { shortDateTime } from '../utils/datetime';
import { downloadText } from '../utils/download';

export const ACTION_LABEL: Record<string, string> = {
  LOGIN_SUCESSO: 'Entrada no sistema',
  LOGIN_FALHA: 'Senha errada',
  LOGIN_BLOQUEADO: 'Acesso bloqueado',
  SESSAO_REUTILIZADA: 'Sessão encerrada por segurança',
  SENHA_ALTERADA: 'Senha alterada',
  SENHA_RECUPERACAO_PEDIDA: 'Recuperação de senha pedida',
  SENHA_REDEFINIDA: 'Senha redefinida por link',
  CONTA_ALTERADA: 'Dados da conta alterados',
  CONTA_EXCLUIDA: 'Conta excluída',
  DADOS_EXPORTADOS: 'Dados pessoais exportados',
  PRONTUARIO_ACESSO_SOLICITADO: 'Acesso ao prontuário pedido',
  PRONTUARIO_ACESSO_ATENDIDO: 'Pedido de prontuário atendido',
  MEDICAL_RECORD_READ: 'Prontuário consultado',
  MEDICAL_RECORD_CREATE: 'Registro de prontuário criado',
  MEDICAL_RECORD_ADDENDUM: 'Adendo de prontuário criado',
  THERAPEUTIC_BOND_END: 'Acompanhamento encerrado',
  CONVITE_ENVIADO: 'Convite enviado',
  CONVITE_CANCELADO: 'Convite cancelado',
  PROFISSIONAL_DESATIVADO: 'Profissional desativado',
  PROFISSIONAL_REATIVADO: 'Profissional reativado',
  TENANT_CRIADO: 'Clínica cadastrada',
};

/** Trilha de auditoria da clínica (RF-024): somente leitura. */
export function ClinicAudit() {
  const [filters, setFilters] = useState<AuditFilters>({ action: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['audit', filters, page],
    queryFn: () => getAudit(filters, page),
    placeholderData: keepPreviousData,
  });
  const download = useMutation({
    mutationFn: () => exportAudit(filters),
    // BOM: o Excel só reconhece os acentos em UTF-8 com ele.
    onSuccess: (csv) => downloadText('auditoria.csv', `\ufeff${csv}`, 'text/csv;charset=utf-8'),
    onError: (err) => notifications.show({ color: 'red', title: 'Não foi possível exportar', message: errorMessage(err) }),
  });
  const set = (patch: Partial<AuditFilters>) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const pages = data ? Math.ceil(data.total / data.pageSize) : 0;

  return (
    <PageSkeleton title="Auditoria" subtitle="Quem fez o quê e quando. Os registros não podem ser alterados.">
      <Group className="psi-card" p="lg" align="flex-end">
        <Select
          label="Ação"
          placeholder="Todas"
          clearable
          searchable
          radius="md"
          data={Object.entries(ACTION_LABEL).map(([value, label]) => ({ value, label }))}
          value={filters.action || null}
          onChange={(v) => set({ action: v ?? '' })}
        />
        <TextInput label="De" type="date" radius="md" value={filters.from} onChange={(e) => set({ from: e.currentTarget.value })} />
        <TextInput label="Até" type="date" radius="md" value={filters.to} onChange={(e) => set({ to: e.currentTarget.value })} />
        <Button
          variant="light"
          radius="md"
          leftSection={<IconDownload size={16} />}
          loading={download.isPending}
          onClick={() => download.mutate()}
        >
          Exportar CSV
        </Button>
      </Group>
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isPending ? (
        <Skeleton height={300} radius={22} />
      ) : data.items.length === 0 ? (
        <EmptyState icon={IconListSearch} title="Nenhum registro encontrado" />
      ) : (
        <Stack>
          <Text fz={14} c="var(--psi-text-2)">
            {data.total} {data.total === 1 ? 'registro' : 'registros'}
          </Text>
          <Box className="psi-card" p="md">
            <Table.ScrollContainer minWidth={560}>
              <Table verticalSpacing="sm">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Data</Table.Th>
                    <Table.Th>Usuário</Table.Th>
                    <Table.Th>Ação</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {data.items.map((r) => (
                    <Table.Tr key={r.id}>
                      <Table.Td>{shortDateTime(r.createdAt)}</Table.Td>
                      <Table.Td>{r.user?.name ?? 'Sistema'}</Table.Td>
                      <Table.Td>{ACTION_LABEL[r.action] ?? r.action}</Table.Td>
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

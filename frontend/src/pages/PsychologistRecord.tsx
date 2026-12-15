import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Grid,
  Group,
  Loader,
  Stack,
  Text,
  Textarea,
  ThemeIcon,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconLock,
  IconNotes,
  IconPencilPlus,
  IconShieldLock,
} from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { ConfirmReasonModal } from '../components/common/ConfirmReasonModal';
import { ErrorState } from '../components/common/ErrorState';
import {
  useCreateRecordEntry,
  useEndBond,
  usePatientRecord,
  useRecordPatients,
} from '../hooks/useMedicalRecords';
import { MAX_RECORD_LENGTH } from '../services/medicalRecordService';
import { errorMessage } from '../services/http';
import { toClinicParts } from '../utils/datetime';
import { initialOf } from '../utils/display';
import { palette } from '../theme';
import type { BondStatus, RecordAddendum, RecordEntry, RecordPatient } from '../types';

const bondMeta: Record<BondStatus, { label: string; color: string }> = {
  ACTIVE: { label: 'Vínculo ativo', color: 'psiGreen' },
  INACTIVE: { label: 'Vínculo inativo', color: 'yellow' },
  ENDED: { label: 'Vínculo encerrado', color: 'gray' },
};

/** "dd/mm/aaaa às hh:mm" no fuso da clínica. */
function fullDateTime(iso: string): string {
  const { date, time } = toClinicParts(iso);
  const [y, m, d] = date.split('-');
  return `${d}/${m}/${y} às ${time}`;
}

export function PsychologistRecord() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('paciente');
  const { data: patients, isPending, isError, refetch } = useRecordPatients();

  const select = (id: string) => setParams({ paciente: id }, { replace: true });

  return (
    <PageSkeleton
      title="Prontuário"
      subtitle="Registros clínicos dos pacientes com vínculo terapêutico com você."
    >
      <Alert
        color="psiTeal"
        variant="light"
        radius="md"
        icon={<IconShieldLock size={20} />}
        title="Conteúdo sigiloso"
      >
        <Text fz={13}>
          Só você acessa o prontuário dos seus pacientes. O conteúdo é guardado criptografado,
          cada abertura e cada registro ficam na auditoria, e nada pode ser editado ou apagado:
          para corrigir, adicione um adendo.
        </Text>
      </Alert>

      <Grid gutter="lg" align="flex-start">
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Text fw={700} fz={16} mb="md">
            Pacientes vinculados
          </Text>
          {isPending && <Loader size="sm" />}
          {isError && <ErrorState message="Não foi possível carregar os pacientes." onRetry={() => refetch()} />}
          {patients?.length === 0 && (
            <Text fz={13} c={palette.textSecondary}>
              Os pacientes aparecem aqui depois que você aceitar a primeira consulta.
            </Text>
          )}
          <Stack gap="sm">
            {patients?.map((p) => (
              <PatientItem
                key={p.patientId}
                patient={p}
                active={p.patientId === selectedId}
                onSelect={() => select(p.patientId)}
              />
            ))}
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, md: 8 }}>
          {selectedId ? (
            <RecordPanel key={selectedId} patientId={selectedId} />
          ) : (
            <Box className="psi-card" p="xl" style={{ display: 'grid', placeItems: 'center', minHeight: 260 }}>
              <Stack align="center" gap={10} maw={420}>
                <ThemeIcon variant="light" color="psiTeal" radius="xl" size={64}>
                  <IconNotes size={32} />
                </ThemeIcon>
                <Text fw={700} fz={18} ta="center">
                  Selecione um paciente
                </Text>
                <Text fz={14} c={palette.textSecondary} ta="center">
                  O prontuário só é aberto quando você escolhe um paciente, e essa abertura fica
                  registrada.
                </Text>
              </Stack>
            </Box>
          )}
        </Grid.Col>
      </Grid>
    </PageSkeleton>
  );
}

function PatientItem({
  patient,
  active,
  onSelect,
}: {
  patient: RecordPatient;
  active: boolean;
  onSelect: () => void;
}) {
  const meta = bondMeta[patient.bondStatus];
  return (
    <UnstyledButton
      onClick={onSelect}
      className="psi-card"
      p="md"
      aria-current={active ? 'true' : undefined}
      style={{ borderColor: active ? palette.green : undefined, borderWidth: active ? 2 : undefined }}
    >
      <Group gap={12} wrap="nowrap">
        <Avatar radius="xl" size={42} color="psiGreen">
          {initialOf(patient.patientName)}
        </Avatar>
        <Box style={{ flex: 1, minWidth: 0 }}>
          <Text fw={700} fz={14} truncate>
            {patient.patientName}
          </Text>
          <Text fz={12} c={palette.textSecondary}>
            {patient.entryCount === 1 ? '1 registro' : `${patient.entryCount} registros`}
            {patient.lastEntryAt && ` • último em ${fullDateTime(patient.lastEntryAt).split(' às')[0]}`}
          </Text>
        </Box>
        <Badge variant="light" color={meta.color} radius="sm" size="sm">
          {meta.label.replace('Vínculo ', '')}
        </Badge>
      </Group>
    </UnstyledButton>
  );
}

function RecordPanel({ patientId }: { patientId: string }) {
  const { data: record, isPending, isError, error, refetch } = usePatientRecord(patientId);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const endBond = useEndBond(patientId);

  if (isPending) {
    return (
      <Box className="psi-card" p="xl">
        <Loader size="sm" />
      </Box>
    );
  }
  if (isError || !record) {
    return <ErrorState message={errorMessage(error, 'Não foi possível abrir o prontuário.')} onRetry={() => refetch()} />;
  }

  const meta = bondMeta[record.bondStatus];
  const newestFirst = [...record.entries].reverse();

  return (
    <Stack gap="md">
      <Group justify="space-between" className="psi-card" p="md">
        <Group gap={12}>
          <Avatar radius="xl" size={48} color="psiGreen">
            {initialOf(record.patientName)}
          </Avatar>
          <Box>
            <Text fw={700} fz={17}>
              {record.patientName}
            </Text>
            <Text fz={12} c={palette.textSecondary}>
              {record.entries.length === 1 ? '1 registro' : `${record.entries.length} registros`}
            </Text>
          </Box>
        </Group>
        <Group gap="xs">
          <Badge variant="light" color={meta.color} radius="sm" size="lg">
            {meta.label}
          </Badge>
          {record.bondStatus !== 'ENDED' && (
            <Button variant="subtle" color="red" size="xs" onClick={() => setConfirmEnd(true)}>
              Encerrar vínculo
            </Button>
          )}
        </Group>
      </Group>

      <ConfirmReasonModal
        opened={confirmEnd}
        onClose={() => setConfirmEnd(false)}
        title="Encerrar vínculo terapêutico"
        description={
          <>
            O prontuário de <b>{record.patientName}</b> continua guardado, mas fica só para
            leitura. O paciente recebe um aviso neutro; o motivo fica apenas na auditoria. Uma
            nova consulta aceita reativa o vínculo.
          </>
        }
        confirmLabel="Encerrar vínculo"
        loading={endBond.isPending}
        onConfirm={(reason) =>
          endBond.mutate(reason, {
            onSuccess: () => {
              setConfirmEnd(false);
              notifications.show({ color: 'psiGreen', title: 'Vínculo encerrado', message: 'O prontuário agora é só leitura.' });
            },
            onError: (err) =>
              notifications.show({ color: 'red', title: 'Não foi possível encerrar', message: errorMessage(err) }),
          })
        }
      />

      {record.canWrite ? (
        <EntryForm patientId={patientId} />
      ) : (
        <Alert color="gray" radius="md" icon={<IconLock size={18} />}>
          Vínculo não está ativo: o prontuário fica disponível só para leitura.
        </Alert>
      )}

      {newestFirst.length === 0 && (
        <Text fz={14} c={palette.textSecondary} ta="center" py="lg">
          Nenhum registro ainda.
        </Text>
      )}
      {newestFirst.map((entry) => (
        <EntryCard key={entry.id} entry={entry} patientId={patientId} canWrite={record.canWrite} />
      ))}
    </Stack>
  );
}

function EntryForm({
  patientId,
  addendumOfId,
  onDone,
}: {
  patientId: string;
  addendumOfId?: string;
  onDone?: () => void;
}) {
  const [content, setContent] = useState('');
  const create = useCreateRecordEntry(patientId);
  const isAddendum = !!addendumOfId;

  const submit = () => {
    create.mutate(
      { content, addendumOfId },
      {
        onSuccess: () => {
          setContent('');
          notifications.show({
            color: 'psiGreen',
            title: isAddendum ? 'Adendo registrado' : 'Registro salvo',
            message: 'Registros do prontuário não podem ser editados depois.',
          });
          onDone?.();
        },
        onError: (err) =>
          notifications.show({ color: 'red', title: 'Não foi possível salvar', message: errorMessage(err) }),
      }
    );
  };

  return (
    <Box className={isAddendum ? undefined : 'psi-card'} p={isAddendum ? 0 : 'md'}>
      <Textarea
        label={isAddendum ? 'Adendo' : 'Novo registro'}
        description={
          isAddendum
            ? 'Correção ou complemento. O registro original continua visível.'
            : 'Evolução da sessão, observações clínicas, encaminhamentos.'
        }
        placeholder={isAddendum ? 'Escreva o adendo...' : 'Escreva o registro da sessão...'}
        autosize
        minRows={isAddendum ? 2 : 4}
        maxRows={14}
        maxLength={MAX_RECORD_LENGTH}
        value={content}
        onChange={(e) => setContent(e.currentTarget.value)}
      />
      <Group justify="space-between" mt="xs">
        <Text fz={11} c={palette.textSecondary}>
          {content.length.toLocaleString('pt-BR')}/{MAX_RECORD_LENGTH.toLocaleString('pt-BR')}
        </Text>
        <Group gap="xs">
          {onDone && (
            <Button variant="subtle" color="gray" size="xs" onClick={onDone} disabled={create.isPending}>
              Cancelar
            </Button>
          )}
          <Button
            size={isAddendum ? 'xs' : 'sm'}
            onClick={submit}
            loading={create.isPending}
            disabled={!content.trim()}
          >
            {isAddendum ? 'Salvar adendo' : 'Salvar registro'}
          </Button>
        </Group>
      </Group>
    </Box>
  );
}

function EntryCard({
  entry,
  patientId,
  canWrite,
}: {
  entry: RecordEntry;
  patientId: string;
  canWrite: boolean;
}) {
  const [adding, setAdding] = useState(false);

  return (
    <Box className="psi-card" p="md" component="article">
      <Text fz={12} fw={600} c={palette.textSecondary} mb={6}>
        {fullDateTime(entry.createdAt)}
      </Text>
      <Text fz={14} style={{ whiteSpace: 'pre-wrap' }}>
        {entry.content}
      </Text>

      {entry.addenda.length > 0 && (
        <Stack gap="xs" mt="md">
          {entry.addenda.map((a) => (
            <AddendumItem key={a.id} addendum={a} />
          ))}
        </Stack>
      )}

      {canWrite && (
        <Box mt="sm">
          {adding ? (
            <EntryForm patientId={patientId} addendumOfId={entry.id} onDone={() => setAdding(false)} />
          ) : (
            <Button
              variant="subtle"
              size="xs"
              leftSection={<IconPencilPlus size={14} />}
              onClick={() => setAdding(true)}
            >
              Adicionar adendo
            </Button>
          )}
        </Box>
      )}
    </Box>
  );
}

function AddendumItem({ addendum }: { addendum: RecordAddendum }) {
  return (
    <Box
      pl="md"
      py={6}
      style={{ borderLeft: `3px solid ${palette.green}`, background: 'var(--psi-soft)', borderRadius: 8 }}
    >
      <Text fz={11} fw={600} c={palette.textSecondary}>
        Adendo • {fullDateTime(addendum.createdAt)}
      </Text>
      <Text fz={13} style={{ whiteSpace: 'pre-wrap' }}>
        {addendum.content}
      </Text>
    </Box>
  );
}

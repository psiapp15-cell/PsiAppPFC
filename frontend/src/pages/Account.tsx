import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Badge,
  Box,
  Button,
  Group,
  Modal,
  NumberInput,
  PasswordInput,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { notifications } from '@mantine/notifications';
import { IconDownload, IconKey, IconTrash } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { ErrorState } from '../components/common/ErrorState';
import { ConfirmReasonModal } from '../components/common/ConfirmReasonModal';
import { ChangePasswordModal } from '../components/layout/ChangePasswordModal';
import { exportMyData } from '../services/authService';
import {
  answerRecordRequest,
  deleteAccount,
  endMyBond,
  getAccount,
  listMyBonds,
  listRecordRequests,
  requestRecord,
  updateAccount,
  type Account as AccountData,
  type AccountUpdate,
  type PatientBond,
} from '../services/accountService';
import { ApiError, errorMessage } from '../services/http';
import { useAuthStore } from '../stores/authStore';
import { palette } from '../theme';
import { downloadText } from '../utils/download';
import { UF_OPTIONS } from '../utils/uf';

const day = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const fail = (title: string) => (err: unknown) =>
  notifications.show({ color: 'red', title, message: errorMessage(err) });

function toForm(a: AccountData) {
  const p = a.psychologistProfile;
  return {
    name: a.name,
    emailReminders: a.emailReminders,
    phone: a.patientProfile?.phone ?? '',
    specialty: p?.specialty ?? '',
    approach: p?.approach ?? '',
    bio: p?.bio ?? '',
    price: (p?.sessionPriceCents != null ? p.sessionPriceCents / 100 : '') as number | string,
    city: p?.city ?? '',
    state: p?.state ?? '',
    ageRange: p?.ageRange ?? '',
    careNotes: p?.careNotes ?? '',
  };
}
type FormValues = ReturnType<typeof toForm>;

/** Campo vazio vira null (a API limpa o valor); só vão os campos do perfil. */
export function toAccountUpdate(v: FormValues, account: AccountData): AccountUpdate {
  const text = (s: string) => s.trim() || null;
  return {
    name: v.name.trim(),
    emailReminders: v.emailReminders,
    ...(account.patientProfile ? { phone: text(v.phone) } : {}),
    ...(account.psychologistProfile
      ? {
          specialty: text(v.specialty),
          approach: text(v.approach),
          bio: text(v.bio),
          sessionPriceCents: v.price === '' ? null : Math.round(Number(v.price) * 100),
          city: text(v.city),
          state: text(v.state),
          ageRange: text(v.ageRange),
          careNotes: text(v.careNotes),
        }
      : {}),
  };
}

export function Account() {
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['account'], queryFn: getAccount });
  return (
    <PageSkeleton title="Minha conta" subtitle="Seus dados, avisos, segurança e privacidade.">
      {isError ? (
        <ErrorState onRetry={() => refetch()} />
      ) : isPending ? (
        <Skeleton height={320} radius={22} />
      ) : (
        <Stack gap="lg" maw={860}>
          <ProfileForm account={data} />
          {data.patientProfile && <MyProfessionals />}
          {data.psychologistProfile && <ReceivedRequests />}
          <Privacy canDelete={Boolean(data.patientProfile || data.psychologistProfile)} />
        </Stack>
      )}
    </PageSkeleton>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <Box className="psi-card" p="xl" component="section" aria-label={title}>
      <Text fw={700} fz={17}>
        {title}
      </Text>
      {hint && (
        <Text fz={13} c={palette.textSecondary}>
          {hint}
        </Text>
      )}
      <Box mt="md">{children}</Box>
    </Box>
  );
}

function ProfileForm({ account }: { account: AccountData }) {
  const qc = useQueryClient();
  const form = useForm<FormValues>({
    initialValues: toForm(account),
    validate: {
      name: (v) => (v.trim().length < 2 ? 'Informe seu nome completo.' : null),
      phone: (v) => (v && !/^[\d\s()+-]{8,20}$/.test(v) ? 'Telefone inválido.' : null),
    },
  });
  // Dados novos do servidor substituem o formulário só depois de salvar.
  useEffect(() => {
    form.setInitialValues(toForm(account));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  const save = useMutation({
    mutationFn: (v: FormValues) => updateAccount(toAccountUpdate(v, account)),
    onSuccess: (updated) => {
      qc.setQueryData(['account'], updated);
      useAuthStore.setState((s) => (s.user ? { user: { ...s.user, name: updated.name } } : s));
      form.resetDirty();
      notifications.show({ color: 'psiGreen', title: 'Dados salvos', message: 'Sua conta foi atualizada.' });
    },
    onError: (err) => {
      if (err instanceof ApiError) form.setErrors(err.fieldErrors);
      fail('Não foi possível salvar')(err);
    },
  });
  const isPsychologist = Boolean(account.psychologistProfile);

  return (
    <form onSubmit={form.onSubmit((v) => save.mutate(v))} noValidate>
      <Section title="Dados pessoais">
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Nome completo" radius="md" {...form.getInputProps('name')} />
          <TextInput label="E-mail" radius="md" value={account.email} readOnly />
          {account.patientProfile && <TextInput label="Telefone" radius="md" {...form.getInputProps('phone')} />}
          {isPsychologist && (
            <TextInput label="CRP" radius="md" value={account.psychologistProfile!.crp} readOnly />
          )}
        </SimpleGrid>
        {isPsychologist && (
          <>
            <Text fw={700} fz={15} mt="xl" mb="sm">
              Perfil profissional
            </Text>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput label="Especialidade" radius="md" maxLength={80} {...form.getInputProps('specialty')} />
              <TextInput label="Abordagem" radius="md" maxLength={120} {...form.getInputProps('approach')} />
              <TextInput label="Cidade" radius="md" maxLength={80} {...form.getInputProps('city')} />
              <Select label="Estado" radius="md" data={UF_OPTIONS} searchable clearable {...form.getInputProps('state')} />
              <NumberInput
                label="Valor da sessão"
                prefix="R$ "
                decimalSeparator=","
                decimalScale={2}
                min={0}
                max={10000}
                radius="md"
                {...form.getInputProps('price')}
              />
              <TextInput
                label="Faixa etária atendida"
                placeholder="Ex.: Adultos"
                radius="md"
                maxLength={60}
                {...form.getInputProps('ageRange')}
              />
            </SimpleGrid>
            <Textarea label="Sobre você" autosize minRows={2} maxLength={1000} radius="md" mt="md" {...form.getInputProps('bio')} />
            <Textarea
              label="Preferências de atendimento"
              description="Aparecem no seu perfil como informação. Não filtram nem bloqueiam pacientes."
              autosize
              minRows={2}
              maxLength={500}
              radius="md"
              mt="md"
              {...form.getInputProps('careNotes')}
            />
          </>
        )}
        <Switch
          mt="lg"
          label="Receber lembretes de consulta por e-mail"
          {...form.getInputProps('emailReminders', { type: 'checkbox' })}
        />
        <Group justify="flex-end" mt="lg">
          <Button type="submit" radius="xl" loading={save.isPending} disabled={!form.isDirty()}>
            Salvar alterações
          </Button>
        </Group>
      </Section>
    </form>
  );
}

/** Paciente: acompanhamentos, encerramento (RF-020) e pedido de acesso ao prontuário (RF-022). */
function MyProfessionals() {
  const qc = useQueryClient();
  const bonds = useQuery({ queryKey: ['my-bonds'], queryFn: listMyBonds });
  const requests = useQuery({ queryKey: ['record-requests'], queryFn: listRecordRequests });
  const [toEnd, setToEnd] = useState<PatientBond | null>(null);
  const ask = useMutation({
    mutationFn: requestRecord,
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['record-requests'] });
      notifications.show({ color: 'psiGreen', title: 'Pedido enviado', message: `Prazo de resposta: ${day(r.dueAt)}.` });
    },
    onError: fail('Não foi possível pedir'),
  });
  const end = useMutation({
    mutationFn: (v: { id: string; reason?: string }) => endMyBond(v.id, v.reason),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-bonds'] });
      setToEnd(null);
    },
    onError: (err) => {
      setToEnd(null);
      fail('Não foi possível encerrar')(err);
    },
  });

  return (
    <Section title="Meus profissionais" hint="Peça acesso ao seu prontuário ou encerre um acompanhamento.">
      {bonds.isError && <ErrorState onRetry={() => bonds.refetch()} />}
      {bonds.data?.length === 0 && (
        <Text fz={14} c={palette.textSecondary}>
          O profissional aparece aqui quando aceita sua primeira consulta.
        </Text>
      )}
      <Stack>
        {bonds.data?.map((b) => {
          const open = requests.data?.find((r) => r.psychologistId === b.psychologistId && !r.answeredAt);
          return (
            <Group key={b.id} justify="space-between">
              <Box>
                <Text fw={600}>{b.psychologist.user.name}</Text>
                <Text fz={13} c={palette.textSecondary}>
                  {b.status === 'ACTIVE' ? 'Em acompanhamento' : 'Acompanhamento encerrado'}
                  {b.startedAt ? ` desde ${day(b.startedAt)}` : ''}
                </Text>
              </Box>
              <Group gap="xs">
                {open ? (
                  <Badge variant="light">Prontuário pedido, até {day(open.dueAt)}</Badge>
                ) : (
                  <Button size="xs" variant="light" radius="xl" loading={ask.isPending} onClick={() => ask.mutate(b.psychologistId)}>
                    Pedir prontuário
                  </Button>
                )}
                {b.status === 'ACTIVE' && (
                  <Button size="xs" variant="subtle" color="red" radius="xl" onClick={() => setToEnd(b)}>
                    Encerrar
                  </Button>
                )}
              </Group>
            </Group>
          );
        })}
      </Stack>
      <ConfirmReasonModal
        opened={toEnd !== null}
        onClose={() => setToEnd(null)}
        title="Encerrar acompanhamento"
        description={`O acompanhamento com ${toEnd?.psychologist.user.name ?? ''} será encerrado. Seus registros continuam guardados.`}
        confirmLabel="Encerrar acompanhamento"
        loading={end.isPending}
        onConfirm={(reason) => toEnd && end.mutate({ id: toEnd.psychologistId, reason })}
      />
    </Section>
  );
}

function ReceivedRequests() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['record-requests'], queryFn: listRecordRequests });
  const answer = useMutation({
    mutationFn: answerRecordRequest,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['record-requests'] }),
    onError: fail('Não foi possível registrar'),
  });
  const open = data?.filter((r) => !r.answeredAt) ?? [];
  if (open.length === 0) return null;
  return (
    <Section title="Pedidos de acesso ao prontuário" hint="Entregue as informações ao paciente e registre aqui.">
      <Stack>
        {open.map((r) => (
          <Group key={r.id} justify="space-between">
            <Text>
              {r.patient.user.name}{' '}
              <Text span fz={13} c={palette.textSecondary}>
                responder até {day(r.dueAt)}
              </Text>
            </Text>
            <Button size="xs" radius="xl" variant="light" loading={answer.isPending} onClick={() => answer.mutate(r.id)}>
              Marcar como atendido
            </Button>
          </Group>
        ))}
      </Stack>
    </Section>
  );
}

function Privacy({ canDelete }: { canDelete: boolean }) {
  const navigate = useNavigate();
  const logout = useAuthStore((s) => s.logout);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [password, setPassword] = useState('');
  const exportData = useMutation({
    mutationFn: exportMyData,
    onSuccess: (d) => downloadText('psiapp-meus-dados.json', JSON.stringify(d, null, 2), 'application/json'),
    onError: fail('Não foi possível exportar'),
  });
  const remove = useMutation({
    mutationFn: () => deleteAccount(password),
    onSuccess: () => {
      logout();
      navigate('/login');
      notifications.show({ title: 'Conta excluída', message: 'Seus dados pessoais foram anonimizados.' });
    },
    onError: fail('Não foi possível excluir'),
  });
  const closeDelete = () => {
    setDeleteOpen(false);
    setPassword('');
  };

  return (
    <Section title="Segurança e privacidade">
      <Group>
        <Button variant="light" radius="xl" leftSection={<IconKey size={16} />} onClick={() => setPasswordOpen(true)}>
          Alterar senha
        </Button>
        <Button
          variant="light"
          radius="xl"
          leftSection={<IconDownload size={16} />}
          loading={exportData.isPending}
          onClick={() => exportData.mutate()}
        >
          Baixar meus dados
        </Button>
        {canDelete && (
          <Button variant="subtle" color="red" radius="xl" leftSection={<IconTrash size={16} />} onClick={() => setDeleteOpen(true)}>
            Excluir conta
          </Button>
        )}
      </Group>
      <ChangePasswordModal opened={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <Modal opened={deleteOpen} onClose={closeDelete} title="Excluir conta" radius="lg" centered>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            remove.mutate();
          }}
        >
          <Stack>
            <Text fz={14}>
              Seus dados pessoais serão anonimizados e você perderá o acesso. Isso não pode ser desfeito. Registros de
              prontuário continuam guardados por no mínimo cinco anos, por exigência do CFP.
            </Text>
            <PasswordInput
              label="Confirme sua senha"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.currentTarget.value)}
            />
            <Group justify="flex-end">
              <Button variant="default" radius="xl" onClick={closeDelete}>
                Voltar
              </Button>
              <Button type="submit" color="red" radius="xl" disabled={!password} loading={remove.isPending}>
                Excluir minha conta
              </Button>
            </Group>
          </Stack>
        </form>
      </Modal>
    </Section>
  );
}

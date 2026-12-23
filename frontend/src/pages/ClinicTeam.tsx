import { useState } from 'react';
import { ActionIcon, Badge, Box, Button, Code, CopyButton, Group, Skeleton, Stack, Table, Text, TextInput } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconX } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { ErrorState } from '../components/common/ErrorState';
import { getClinic, inviteProfessional, revokeInvite, setProfessionalActive } from '../services/clinicService';
import { errorMessage } from '../services/http';
import { palette } from '../theme';

const fail = (title: string) => (err: unknown) =>
  notifications.show({ color: 'red', title, message: errorMessage(err) });

function CopyLink({ link }: { link: string }) {
  return (
    <Group gap="xs" wrap="nowrap">
      <Code style={{ overflowWrap: 'anywhere' }}>{link}</Code>
      <CopyButton value={link}>
        {({ copied, copy }) => (
          <Button size="xs" radius="xl" variant="light" onClick={copy} style={{ flexShrink: 0 }}>
            {copied ? 'Copiado' : 'Copiar'}
          </Button>
        )}
      </CopyButton>
    </Group>
  );
}

/** Equipe da clínica (RF-023): profissionais, convites e link de cadastro de pacientes. */
export function ClinicTeam() {
  const qc = useQueryClient();
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ['clinic'], queryFn: getClinic });
  const refresh = () => qc.invalidateQueries({ queryKey: ['clinic'] });
  const [email, setEmail] = useState('');
  const invite = useMutation({
    mutationFn: inviteProfessional,
    onSuccess: () => {
      setEmail('');
      refresh();
    },
    onError: fail('Não foi possível convidar'),
  });
  const revoke = useMutation({ mutationFn: revokeInvite, onSuccess: refresh, onError: fail('Não foi possível cancelar') });
  const toggle = useMutation({
    mutationFn: (v: { id: string; active: boolean }) => setProfessionalActive(v.id, v.active),
    onSuccess: refresh,
    onError: fail('Não foi possível alterar'),
  });

  if (isError || isPending) {
    return (
      <PageSkeleton title="Equipe" subtitle="Profissionais e convites da clínica.">
        {isError ? <ErrorState onRetry={() => refetch()} /> : <Skeleton height={280} radius={22} />}
      </PageSkeleton>
    );
  }

  return (
    <PageSkeleton title={data.name} subtitle="Profissionais e convites da clínica.">
      <Box className="psi-card" p="lg">
        <Text fw={700} fz={17} mb="sm">
          Profissionais
        </Text>
        {data.professionals.length === 0 ? (
          <Text fz={14} c={palette.textSecondary}>
            Convide o primeiro profissional abaixo.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Nome</Table.Th>
                  <Table.Th>CRP</Table.Th>
                  <Table.Th>Consultas futuras</Table.Th>
                  <Table.Th>Situação</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.professionals.map((p) => (
                  <Table.Tr key={p.id}>
                    <Table.Td>
                      <Text fw={600} fz={14}>
                        {p.user.name}
                      </Text>
                      <Text fz={12} c={palette.textSecondary}>
                        {p.user.email}
                      </Text>
                    </Table.Td>
                    <Table.Td>{p.crp}</Table.Td>
                    <Table.Td>{p.upcomingAppointments}</Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={p.active ? 'psiGreen' : 'gray'}>
                        {p.active ? 'Ativo' : 'Desativado'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Button
                        size="xs"
                        radius="xl"
                        variant="subtle"
                        color={p.active ? 'red' : 'psiGreen'}
                        loading={toggle.isPending && toggle.variables?.id === p.id}
                        aria-label={`${p.active ? 'Desativar' : 'Reativar'} ${p.user.name}`}
                        onClick={() => toggle.mutate({ id: p.id, active: !p.active })}
                      >
                        {p.active ? 'Desativar' : 'Reativar'}
                      </Button>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Box>

      <Box className="psi-card" p="lg">
        <Text fw={700} fz={17} mb="sm">
          Convites
        </Text>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            invite.mutate(email.trim());
          }}
        >
          <Group align="flex-end">
            <TextInput
              label="E-mail do psicólogo"
              type="email"
              required
              radius="md"
              style={{ flex: '1 1 260px' }}
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
            />
            <Button type="submit" radius="xl" loading={invite.isPending}>
              Convidar
            </Button>
          </Group>
        </form>
        {invite.data && (
          <Stack gap={6} mt="md" role="status">
            <Text fz={14}>
              {invite.data.emailSent
                ? 'Convite enviado por e-mail. Se preferir, envie este link:'
                : 'O e-mail não foi enviado. Envie este link ao profissional:'}
            </Text>
            <CopyLink link={invite.data.link} />
          </Stack>
        )}
        <Stack gap="xs" mt="md">
          {data.invites.map((i) => (
            <Group key={i.id} justify="space-between">
              <Text fz={14}>
                {i.email}{' '}
                <Text span fz={12} c={palette.textSecondary}>
                  {i.expired ? 'expirado' : `válido até ${new Date(i.expiresAt).toLocaleDateString('pt-BR')}`}
                </Text>
              </Text>
              <ActionIcon variant="subtle" color="gray" aria-label={`Cancelar convite de ${i.email}`} onClick={() => revoke.mutate(i.id)}>
                <IconX size={16} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
      </Box>

      <Box className="psi-card" p="lg">
        <Text fw={700} fz={17}>
          Cadastro de pacientes
        </Text>
        <Text fz={13} c={palette.textSecondary} mb="sm">
          Quem se cadastra por este link encontra os profissionais desta clínica.
        </Text>
        <CopyLink link={`${window.location.origin}/register?clinica=${data.id}`} />
      </Box>
    </PageSkeleton>
  );
}

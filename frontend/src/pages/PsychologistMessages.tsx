import { Badge, Box, Button, Group, Stack, Text, ThemeIcon, UnstyledButton } from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { PageSkeleton } from '../components/layout/PageSkeleton';
import { MessagesCenter } from '../components/messages/MessagesCenter';
import {
  useMarkNotificationRead,
  useMarkNotificationsRead,
  useNotifications,
} from '../hooks/usePsychologistConsole';
import { useOpenNotification } from '../hooks/useOpenNotification';
import { notificationTarget } from '../utils/notificationTarget';
import { USE_MOCKS } from '../config/runtime';
import { palette } from '../theme';
import { shortDateTime } from '../utils/datetime';

export function PsychologistMessages() {
  const { data: notifs } = useNotifications('psychologist');
  const markAll = useMarkNotificationsRead('psychologist');
  const markOne = useMarkNotificationRead('psychologist');
  const openNotification = useOpenNotification('psychologist');

  return (
    <PageSkeleton
      title="Mensagens"
      subtitle={
        USE_MOCKS
          ? 'Comunicados administrativos e notificações internas. Dados simulados.'
          : 'Mensagens dos seus pacientes e notificações internas da agenda (atualizadas automaticamente).'
      }
    >
      <MessagesCenter audience="psychologist" />

      {/* Notificações internas */}
      <Box>
        <Group justify="space-between" mb="md">
          <Text fw={700} fz={16}>
            Notificações internas
          </Text>
          <Button
            size="xs"
            variant="light"
            color="psiGreen"
            radius="xl"
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Marcar todas como lidas
          </Button>
        </Group>
        {!notifs || notifs.length === 0 ? (
          <Box className="psi-card" p={32} style={{ display: 'grid', placeItems: 'center' }}>
            <Text fz={13} c={palette.textSecondary}>
              Sem notificações.
            </Text>
          </Box>
        ) : (
          <Stack gap="sm">
            {notifs.map((n) => (
              <Group
                key={n.id}
                gap={12}
                wrap="nowrap"
                className="psi-card"
                p="md"
              >
                {/* "Marcar lida" fica fora: um botão não pode conter outro. */}
                <UnstyledButton
                  style={{ flex: 1, minWidth: 0, cursor: notificationTarget(n.kind, 'psychologist') ? 'pointer' : 'default' }}
                  onClick={() => openNotification(n)}
                >
                  <Group gap={12} wrap="nowrap">
                    <ThemeIcon variant="light" color={n.read ? 'gray' : 'psiTeal'} radius="xl" size={38}>
                      <IconBell size={18} />
                    </ThemeIcon>
                    <Box style={{ flex: 1 }}>
                      <Group gap={8}>
                        <Text fw={600} fz={14}>
                          {n.title}
                        </Text>
                        {!n.read && (
                          <Badge color="psiTeal" variant="filled" radius="sm" size="sm">
                            Nova
                          </Badge>
                        )}
                      </Group>
                      <Text fz={13} c={palette.textSecondary}>
                        {n.message}
                      </Text>
                      <Text fz={11} c={palette.textSecondary} mt={2}>
                        {shortDateTime(n.createdAt)}
                      </Text>
                    </Box>
                  </Group>
                </UnstyledButton>
                {!n.read && (
                  <Button
                    size="xs"
                    variant="subtle"
                    color="psiTeal"
                    onClick={() => markOne.mutate(n.id)}
                  >
                    Marcar lida
                  </Button>
                )}
              </Group>
            ))}
          </Stack>
        )}
      </Box>
    </PageSkeleton>
  );
}

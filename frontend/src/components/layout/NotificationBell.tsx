import { useState } from 'react';
import {
  ActionIcon,
  Button,
  Group,
  Indicator,
  Popover,
  ScrollArea,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import { IconBell, IconChevronRight } from '@tabler/icons-react';
import { useMarkNotificationsRead, useNotifications } from '../../hooks/usePsychologistConsole';
import { useOpenNotification } from '../../hooks/useOpenNotification';
import type { NotificationKind } from '../../types';
import { palette } from '../../theme';
import { shortDateTime } from '../../utils/datetime';
import { notificationTarget } from '../../utils/notificationTarget';

const KIND_COLOR: Record<NotificationKind, string> = {
  request: '#E2B33C',
  confirm: '#5F8F66',
  reject: '#D9694C',
  cancel: '#9b9b9b',
  expire: '#E8833A',
  reschedule: '#7950F2',
  message: '#2F6F73',
  record: '#2F6F73',
  system: '#6F6A64',
};

/**
 * Sino do cabeçalho (RF-013): contador de não lidas, últimas notificações e
 * "marcar todas como lidas". Clicar numa notificação marca como lida e abre a
 * tela relacionada (ex.: nova solicitação → Solicitações). Em modo API atualiza a cada 30 s.
 */
export function NotificationBell({ audience }: { audience: 'patient' | 'psychologist' }) {
  const [opened, setOpened] = useState(false);
  const { data } = useNotifications(audience);
  const markAll = useMarkNotificationsRead(audience);
  const open = useOpenNotification(audience);
  const items = data ?? [];
  const unread = items.filter((n) => !n.read).length;

  return (
    <Popover
      width={360}
      position="bottom-end"
      radius="md"
      shadow="md"
      withinPortal
      opened={opened}
      onChange={setOpened}
    >
      <Indicator label={unread > 9 ? '9+' : unread} size={18} color="red" offset={6} disabled={unread === 0}>
        {/* O alvo é o botão: os atributos ARIA do Popover não valem numa div. */}
        <Popover.Target>
          <ActionIcon
            variant="subtle"
            radius="xl"
            size={42}
            color="gray"
            aria-label={unread > 0 ? `Notificações (${unread} não lidas)` : 'Notificações'}
            onClick={() => setOpened((o) => !o)}
          >
            <IconBell size={20} />
          </ActionIcon>
        </Popover.Target>
      </Indicator>
      <Popover.Dropdown p={0}>
        <Group justify="space-between" px="md" py="sm" style={{ borderBottom: `1px solid ${palette.border}` }}>
          <Text fw={700} fz={14}>
            Notificações
          </Text>
          <Button
            size="compact-xs"
            variant="subtle"
            color="psiGreen"
            disabled={unread === 0}
            loading={markAll.isPending}
            onClick={() => markAll.mutate()}
          >
            Marcar todas como lidas
          </Button>
        </Group>
        {items.length === 0 ? (
          <Text fz={13} c={palette.textSecondary} p="md" ta="center">
            Sem notificações por enquanto.
          </Text>
        ) : (
          <ScrollArea.Autosize mah={380}>
            <Stack gap={0}>
              {items.slice(0, 20).map((n) => {
                const goes = Boolean(notificationTarget(n.kind, audience));
                return (
                  <UnstyledButton
                    key={n.id}
                    px="md"
                    py="sm"
                    aria-label={n.title}
                    style={{
                      borderLeft: `3px solid ${KIND_COLOR[n.kind]}`,
                      background: n.read ? undefined : 'var(--psi-unread)',
                      cursor: goes || !n.read ? 'pointer' : 'default',
                    }}
                    onClick={() => {
                      if (open(n)) setOpened(false);
                    }}
                  >
                    <Group justify="space-between" wrap="nowrap" align="flex-start" gap={8}>
                      <div>
                        <Text fw={n.read ? 500 : 700} fz={13}>
                          {n.title}
                        </Text>
                        <Text fz={12} c={palette.textSecondary}>
                          {n.message}
                        </Text>
                        <Text fz={11} c={palette.textSecondary} mt={2}>
                          {shortDateTime(n.createdAt)}
                        </Text>
                      </div>
                      {goes && <IconChevronRight size={16} color={palette.textSecondary} />}
                    </Group>
                  </UnstyledButton>
                );
              })}
            </Stack>
          </ScrollArea.Autosize>
        )}
      </Popover.Dropdown>
    </Popover>
  );
}

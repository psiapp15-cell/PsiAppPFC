import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Select,
  Skeleton,
  Stack,
  Tabs,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconMail,
  IconMailOpened,
  IconSend,
} from '@tabler/icons-react';
import {
  useInbox,
  useMarkMessageRead,
  useMessageContacts,
  useSendMessage,
  useSentMessages,
} from '../../hooks/useMessages';
import { errorMessage } from '../../services/http';
import type { MessageItem } from '../../types';
import { palette } from '../../theme';
import { shortDateTime } from '../../utils/datetime';

const MAX_BODY = 2000;

interface MessagesCenterProps {
  audience: 'patient' | 'psychologist';
}

/**
 * Mensagens administrativas entre paciente e psicólogo (RF-011, RNE-020).
 * Só aparecem como destinatários as pessoas com consulta registrada. O aviso de
 * canal não emergencial (CVV 188 / SAMU 192) fica sempre visível.
 */
export function MessagesCenter({ audience }: MessagesCenterProps) {
  const [params, setParams] = useSearchParams();
  const inbox = useInbox(audience);
  const sent = useSentMessages(audience);
  const contacts = useMessageContacts(audience);
  const send = useSendMessage(audience);
  const markRead = useMarkMessageRead(audience);

  const [recipientId, setRecipientId] = useState<string | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  // "Mensagem" na lista de consultas abre esta tela com ?to=<id do usuário>.
  const preselected = params.get('to');
  useEffect(() => {
    if (preselected && contacts.data?.some((c) => c.id === preselected)) {
      setRecipientId(preselected);
    }
  }, [preselected, contacts.data]);

  const contactOptions = (contacts.data ?? []).map((c) => ({ value: c.id, label: c.name }));
  // Só dá para responder a quem está na lista de contatos (RNE-020).
  const contactIds = new Set(contactOptions.map((c) => c.value));
  const unread = inbox.data?.filter((m) => !m.read).length ?? 0;

  function reply(m: MessageItem) {
    setRecipientId(m.counterpartId);
    setSubject(m.subject.startsWith('Re:') ? m.subject : `Re: ${m.subject}`);
    if (!m.read) markRead.mutate(m.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleSend() {
    if (!recipientId) return;
    send.mutate(
      { recipientId, subject: subject.trim() || undefined, body: body.trim() },
      {
        onSuccess: () => {
          notifications.show({
            color: 'psiGreen',
            title: 'Mensagem enviada',
            message: 'O destinatário foi notificado.',
          });
          setSubject('');
          setBody('');
          if (preselected) setParams({}, { replace: true });
        },
        onError: (err) =>
          notifications.show({ color: 'red', title: 'Não foi possível enviar', message: errorMessage(err) }),
      }
    );
  }

  return (
    <Stack gap="lg">
      <Alert
        color="orange"
        variant="light"
        radius="md"
        icon={<IconAlertTriangle size={18} />}
        title="Canal administrativo, não é para emergências"
      >
        Use as mensagens para combinar horários e assuntos do atendimento. Em situação de crise, ligue
        para o <b>CVV (188)</b> ou para o <b>SAMU (192)</b>.
      </Alert>

      {/* Nova mensagem */}
      <Box className="psi-card" p="lg">
        <Text fw={700} fz={16} mb="md">
          Nova mensagem
        </Text>
        {contacts.isSuccess && contactOptions.length === 0 ? (
          <Text fz={13} c={palette.textSecondary}>
            {audience === 'patient'
              ? 'Você poderá enviar mensagens para um psicólogo depois de solicitar uma consulta com ele.'
              : 'Você poderá enviar mensagens para pacientes que solicitaram consulta com você.'}
          </Text>
        ) : (
          <Stack gap="sm">
            <Group grow align="flex-start">
              <Select
                label="Para"
                placeholder={contacts.isPending ? 'Carregando...' : 'Escolha o destinatário'}
                data={contactOptions}
                value={recipientId}
                onChange={setRecipientId}
                searchable
                radius="md"
              />
              <TextInput
                label="Assunto (opcional)"
                maxLength={140}
                value={subject}
                onChange={(e) => setSubject(e.currentTarget.value)}
                radius="md"
              />
            </Group>
            <Textarea
              label="Mensagem"
              autosize
              minRows={3}
              maxLength={MAX_BODY}
              value={body}
              onChange={(e) => setBody(e.currentTarget.value)}
              description={`${body.length}/${MAX_BODY} caracteres`}
              radius="md"
            />
            <Group justify="flex-end">
              <Button
                color="psiGreen"
                radius="xl"
                leftSection={<IconSend size={16} />}
                disabled={!recipientId || !body.trim()}
                loading={send.isPending}
                onClick={handleSend}
              >
                Enviar
              </Button>
            </Group>
          </Stack>
        )}
      </Box>

      {/* Caixas */}
      <Tabs defaultValue="inbox" color="psiGreen" radius="md">
        <Tabs.List mb="md">
          <Tabs.Tab value="inbox">
            Recebidas
            {unread > 0 && (
              <Badge ml={8} size="sm" color="psiGreen" variant="filled" radius="sm">
                {unread}
              </Badge>
            )}
          </Tabs.Tab>
          <Tabs.Tab value="sent">Enviadas</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="inbox">
          <MessageList
            loading={inbox.isPending}
            error={inbox.isError}
            items={inbox.data ?? []}
            empty="Nenhuma mensagem recebida."
            onReply={reply}
            canReply={(m) => contactIds.has(m.counterpartId)}
            onMarkRead={(id) => markRead.mutate(id)}
          />
        </Tabs.Panel>
        <Tabs.Panel value="sent">
          <MessageList
            loading={sent.isPending}
            error={sent.isError}
            items={sent.data ?? []}
            empty="Você ainda não enviou mensagens."
          />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

interface MessageListProps {
  loading: boolean;
  error: boolean;
  items: MessageItem[];
  empty: string;
  onReply?: (m: MessageItem) => void;
  canReply?: (m: MessageItem) => boolean;
  onMarkRead?: (id: string) => void;
}

function MessageList({ loading, error, items, empty, onReply, canReply, onMarkRead }: MessageListProps) {
  if (loading) {
    return (
      <Stack gap="sm">
        {Array.from({ length: 2 }).map((_, i) => (
          <Skeleton key={i} height={84} radius={18} />
        ))}
      </Stack>
    );
  }
  if (error) {
    return (
      <Alert color="red" variant="light" radius="md">
        Não foi possível carregar as mensagens.
      </Alert>
    );
  }
  if (items.length === 0) {
    return (
      <Box className="psi-card" p={32} style={{ display: 'grid', placeItems: 'center' }}>
        <Text fz={13} c={palette.textSecondary}>
          {empty}
        </Text>
      </Box>
    );
  }
  return (
    <Stack gap="sm">
      {items.map((m) => (
        <Group key={m.id} justify="space-between" wrap="nowrap" className="psi-card" p="md" align="flex-start">
          <Group gap={14} wrap="nowrap" align="flex-start">
            <ThemeIcon variant="light" color={m.read ? 'gray' : 'psiGreen'} radius="xl" size={40}>
              {m.read ? <IconMailOpened size={20} /> : <IconMail size={20} />}
            </ThemeIcon>
            <Box>
              <Group gap={8}>
                <Text fw={700} fz={14}>
                  {m.subject}
                </Text>
                {m.priority === 'alta' && (
                  <Badge color="red" variant="light" radius="sm" size="sm">
                    Alta
                  </Badge>
                )}
                {!m.read && (
                  <Badge color="psiGreen" variant="filled" radius="sm" size="sm">
                    Nova
                  </Badge>
                )}
              </Group>
              <Text fz={12} c={palette.textSecondary}>
                {m.direction === 'in' ? 'De' : 'Para'} {m.counterpartName} • {shortDateTime(m.date)}
              </Text>
              <Text fz={13} mt={6} style={{ whiteSpace: 'pre-wrap' }}>
                {m.body}
              </Text>
            </Box>
          </Group>
          {m.direction === 'in' && (
            <Stack gap={4} align="flex-end">
              {onReply && canReply?.(m) && (
                <Button
                  size="xs"
                  variant="light"
                  color="psiGreen"
                  radius="xl"
                  leftSection={<IconArrowBackUp size={14} />}
                  onClick={() => onReply(m)}
                >
                  Responder
                </Button>
              )}
              {!m.read && onMarkRead && (
                <Button size="xs" variant="subtle" color="psiGreen" onClick={() => onMarkRead(m.id)}>
                  Marcar lida
                </Button>
              )}
            </Stack>
          )}
        </Group>
      ))}
    </Stack>
  );
}

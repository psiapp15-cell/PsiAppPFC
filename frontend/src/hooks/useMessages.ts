import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  listContacts,
  listInbox,
  listSent,
  markMessageRead,
  sendMessage,
} from '../services/messageService';
import { USE_MOCKS } from '../config/runtime';
import type { SendMessageRequest, UserRole } from '../types';

const INBOX = (audience: UserRole) => ['messages', 'inbox', audience];
const SENT = (audience: UserRole) => ['messages', 'sent', audience];

/** RF-011: novas mensagens por atualização periódica (15 s) em modo API. */
const POLL_MS = USE_MOCKS ? false : 15_000;

export function useInbox(audience: UserRole) {
  return useQuery({ queryKey: INBOX(audience), queryFn: () => listInbox(audience), refetchInterval: POLL_MS });
}

export function useSentMessages(audience: UserRole) {
  return useQuery({ queryKey: SENT(audience), queryFn: () => listSent(audience) });
}

export function useMessageContacts(audience: UserRole) {
  return useQuery({ queryKey: ['messages', 'contacts', audience], queryFn: () => listContacts(audience) });
}

export function useSendMessage(audience: UserRole) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: SendMessageRequest) => sendMessage(input, audience),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['messages'] });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}

export function useMarkMessageRead(audience: UserRole) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markMessageRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: INBOX(audience) }),
  });
}

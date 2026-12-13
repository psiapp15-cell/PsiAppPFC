import { USE_MOCKS } from '../config/runtime';
import { apiRequest } from './apiClient';
import { ApiError, delay } from './http';
import { adminMessages, currentPatient, currentPsychologist } from '../mocks/data';
import { mapApiMessage } from './mappers/messageMapper';
import { pushNotification } from './notificationService';
import type { Message, MessageContact, MessageItem, SendMessageRequest, UserRole } from '../types';

/**
 * Mensagens administrativas entre paciente e psicólogo (RF-011, RNE-020).
 *
 * Modo API: GET /messages (recebidas), GET /messages/sent, GET /messages/contacts,
 * POST /messages e PATCH /messages/:id/read. A API sabe quem é o usuário pelo token.
 *
 * Modo demonstração: "banco" em memória com remetente e destinatário. Cada perfil
 * vê na caixa de entrada o que foi enviado PARA ele (antes a lista de enviadas era
 * única e a Dra. Ana via como "enviada" a mensagem que a Camila mandou).
 */

type Audience = UserRole; // 'patient' | 'psychologist'

interface MockParty {
  id: string;
  name: string;
  role: 'PATIENT' | 'PSYCHOLOGIST' | 'SYSTEM';
}

interface MockMessage {
  id: string;
  from: MockParty;
  to: MockParty;
  subject: string;
  body: string;
  date: string;
  read: boolean;
  priority: 'normal' | 'alta';
}

const DEMO_PATIENT: MockParty = { id: 'demo-pat', name: currentPatient.name, role: 'PATIENT' };
const DEMO_PSYCHOLOGIST: MockParty = { id: 'demo-psy', name: currentPsychologist.name, role: 'PSYCHOLOGIST' };

const me = (audience: Audience) => (audience === 'patient' ? DEMO_PATIENT : DEMO_PSYCHOLOGIST);
const other = (audience: Audience) => (audience === 'patient' ? DEMO_PSYCHOLOGIST : DEMO_PATIENT);

// Comunicados da equipe (mocks) chegam para a psicóloga, como antes.
const mockDb: MockMessage[] = adminMessages.map((m) => ({
  id: m.id,
  from: { id: `equipe-${m.id}`, name: m.from, role: 'SYSTEM' },
  to: DEMO_PSYCHOLOGIST,
  subject: m.subject,
  body: m.body,
  date: m.date,
  read: m.read,
  priority: m.priority,
}));

function toItem(m: MockMessage, direction: 'in' | 'out'): MessageItem {
  const counterpart = direction === 'in' ? m.from : m.to;
  return {
    id: m.id,
    direction,
    counterpartName: counterpart.name,
    counterpartId: counterpart.id,
    subject: m.subject,
    body: m.body,
    date: m.date,
    read: direction === 'out' ? true : m.read,
    priority: m.priority,
  };
}

const newestFirst = (a: MockMessage, b: MockMessage) => b.date.localeCompare(a.date);

export async function listInbox(audience: Audience): Promise<MessageItem[]> {
  if (!USE_MOCKS) {
    const rows = await apiRequest<Message[]>('/messages');
    return rows.map((m) => mapApiMessage(m, 'in'));
  }
  const mine = me(audience).id;
  return delay(
    mockDb.filter((m) => m.to.id === mine).sort(newestFirst).map((m) => toItem(m, 'in')),
    300
  );
}

export async function listSent(audience: Audience): Promise<MessageItem[]> {
  if (!USE_MOCKS) {
    const rows = await apiRequest<Message[]>('/messages/sent');
    return rows.map((m) => mapApiMessage(m, 'out'));
  }
  const mine = me(audience).id;
  return delay(
    mockDb.filter((m) => m.from.id === mine).sort(newestFirst).map((m) => toItem(m, 'out')),
    300
  );
}

/** Com quem o usuário pode falar: a outra parte de alguma consulta (RNE-020). */
export async function listContacts(audience: Audience): Promise<MessageContact[]> {
  if (!USE_MOCKS) return apiRequest<MessageContact[]>('/messages/contacts');
  const o = other(audience);
  return delay([{ id: o.id, name: o.name, role: o.role as MessageContact['role'] }], 200);
}

export async function sendMessage(input: SendMessageRequest, audience: Audience): Promise<MessageItem> {
  if (!input.body.trim()) {
    return delay(null as never).then(() => {
      throw new ApiError('Escreva a mensagem antes de enviar.', { status: 400 });
    });
  }
  if (!USE_MOCKS) {
    const created = await apiRequest<Message>('/messages', { method: 'POST', body: input });
    return mapApiMessage(created, 'out');
  }
  const recipient = other(audience);
  if (input.recipientId !== recipient.id) {
    return delay(null as never).then(() => {
      throw new ApiError('Destinatário não encontrado.', { status: 404 });
    });
  }
  const message: MockMessage = {
    id: `m${Date.now()}`,
    from: me(audience),
    to: recipient,
    subject: input.subject?.trim() || '(sem assunto)',
    body: input.body.trim(),
    date: new Date().toISOString(),
    read: false,
    priority: 'normal',
  };
  mockDb.unshift(message);
  // Igual à API: o destinatário recebe notificação de nova mensagem (RF-013).
  pushNotification({
    kind: 'message',
    title: 'Nova mensagem',
    message: `${message.from.name} enviou: ${message.subject}.`,
    audience: audience === 'patient' ? 'psychologist' : 'patient',
  });
  return delay(toItem(message, 'out'), 300);
}

export async function markMessageRead(id: string): Promise<void> {
  if (!USE_MOCKS) {
    await apiRequest<{ id: string; read: boolean }>(`/messages/${id}/read`, { method: 'PATCH' });
    return;
  }
  const m = mockDb.find((item) => item.id === id);
  if (m) m.read = true;
  return delay(undefined, 150);
}

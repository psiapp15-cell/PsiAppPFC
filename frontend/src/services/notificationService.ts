import type { InternalNotification, NotificationKind, UserRole } from '../types';
import { delay } from './http';
import { USE_MOCKS } from '../config/runtime';
import { apiRequest } from './apiClient';
import { mapApiNotification, type ApiNotification } from './mappers/notificationMapper';

let nextId = 100;

const db: InternalNotification[] = [
  {
    id: 'n1',
    kind: 'request',
    title: 'Nova solicitação de consulta',
    message: 'Rafael Lima solicitou um horário para Ter, 02/06 às 10:00.',
    createdAt: '2026-05-29T12:00:00.000Z',
    read: false,
    audience: 'psychologist',
  },
  {
    id: 'n2',
    kind: 'system',
    title: 'Disponibilidade publicada',
    message: 'Seus horários ficaram visíveis para pacientes na busca.',
    createdAt: '2026-05-28T10:00:00.000Z',
    read: true,
    audience: 'psychologist',
  },
];

export async function listNotifications(
  audience: UserRole
): Promise<InternalNotification[]> {
  if (!USE_MOCKS) {
    // A API já filtra pelo usuário do token; `audience` só preenche o modelo do front.
    const rows = await apiRequest<ApiNotification[]>('/notifications/me');
    return rows.map((n) => mapApiNotification(n, audience));
  }
  const items = db
    .filter((n) => n.audience === audience)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((n) => ({ ...n }));
  return delay(items, 300);
}

export function pushNotification(input: {
  kind: NotificationKind;
  title: string;
  message: string;
  audience: UserRole;
}): InternalNotification {
  const notification: InternalNotification = {
    id: `n${(nextId += 1)}`,
    createdAt: new Date().toISOString(),
    read: false,
    ...input,
  };
  db.unshift(notification);
  return notification;
}

export async function markAllRead(audience: UserRole): Promise<void> {
  if (!USE_MOCKS) {
    await apiRequest<{ ok: boolean }>('/notifications/me/read-all', { method: 'PATCH' });
    return;
  }
  db.forEach((n) => {
    if (n.audience === audience) n.read = true;
  });
  return delay(undefined, 200);
}

/** Marca uma notificação como lida (clique na notificação). */
export async function markRead(id: string): Promise<void> {
  if (!USE_MOCKS) {
    await apiRequest<{ id: string; read: boolean }>(`/notifications/${id}/read`, { method: 'PATCH' });
    return;
  }
  const n = db.find((item) => item.id === id);
  if (n) n.read = true;
  return delay(undefined, 150);
}

import type { InternalNotification, NotificationKind, UserRole } from '../../types';

export type ApiNotificationType =
  | 'APPOINTMENT_REQUEST'
  | 'APPOINTMENT_CONFIRMED'
  | 'APPOINTMENT_REJECTED'
  | 'APPOINTMENT_CANCELLED'
  | 'APPOINTMENT_EXPIRED'
  | 'APPOINTMENT_RESCHEDULED'
  | 'NEW_MESSAGE'
  | 'APPOINTMENT_REMINDER'
  | 'RECORD_ACCESS_REQUEST'
  | 'SYSTEM';

/** Notificação como devolvida por GET /notifications/me. */
export interface ApiNotification {
  id: string;
  type: ApiNotificationType | string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

const KIND_BY_TYPE: Record<ApiNotificationType, NotificationKind> = {
  APPOINTMENT_REQUEST: 'request',
  APPOINTMENT_CONFIRMED: 'confirm',
  APPOINTMENT_REJECTED: 'reject',
  APPOINTMENT_CANCELLED: 'cancel',
  APPOINTMENT_EXPIRED: 'expire',
  APPOINTMENT_RESCHEDULED: 'reschedule',
  NEW_MESSAGE: 'message',
  APPOINTMENT_REMINDER: 'confirm',
  RECORD_ACCESS_REQUEST: 'record',
  SYSTEM: 'system',
};

/** `type` da API → `kind` do front. Tipo desconhecido vira 'system' (não quebra a tela). */
export function kindFromType(type: string): NotificationKind {
  return KIND_BY_TYPE[type as ApiNotificationType] ?? 'system';
}

export function mapApiNotification(n: ApiNotification, audience: UserRole): InternalNotification {
  return {
    id: n.id,
    kind: kindFromType(n.type),
    title: n.title,
    message: n.message,
    createdAt: n.createdAt,
    read: n.read,
    audience,
  };
}

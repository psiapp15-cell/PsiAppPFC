import type { NotificationKind, UserRole } from '../types';

/**
 * Tela que abre ao clicar numa notificação (RF-013).
 * Ex.: psicóloga clica em "Nova solicitação de consulta" → Solicitações;
 * paciente clica em "Consulta confirmada" → Minhas consultas › Confirmadas.
 * `null` = notificação só informativa (não navega).
 */
const PSYCHOLOGIST: Record<NotificationKind, string | null> = {
  request: '/psychologist/requests',
  confirm: '/psychologist/schedule',
  reschedule: '/psychologist/schedule',
  reject: '/psychologist/schedule',
  cancel: '/psychologist/schedule',
  expire: '/psychologist/schedule',
  message: '/psychologist/messages',
  record: '/psychologist/account',
  system: null,
};

const PATIENT: Record<NotificationKind, string | null> = {
  request: '/patient/appointments/pendentes',
  confirm: '/patient/appointments/confirmadas',
  reschedule: '/patient/appointments/confirmadas',
  reject: '/patient/appointments/encerradas',
  cancel: '/patient/appointments/encerradas',
  expire: '/patient/appointments/encerradas',
  message: '/patient/messages',
  record: '/patient/account',
  system: null,
};

export function notificationTarget(kind: NotificationKind, audience: UserRole): string | null {
  return (audience === 'psychologist' ? PSYCHOLOGIST : PATIENT)[kind] ?? null;
}

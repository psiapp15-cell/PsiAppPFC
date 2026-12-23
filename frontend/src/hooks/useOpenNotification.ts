import { useNavigate } from 'react-router-dom';
import type { InternalNotification, UserRole } from '../types';
import { notificationTarget } from '../utils/notificationTarget';
import { useMarkNotificationRead } from './usePsychologistConsole';

/** Clique numa notificação: marca como lida e abre a tela relacionada. */
export function useOpenNotification(audience: Exclude<UserRole, 'clinic'>) {
  const navigate = useNavigate();
  const markOne = useMarkNotificationRead(audience);

  return (n: InternalNotification) => {
    if (!n.read) markOne.mutate(n.id);
    const target = notificationTarget(n.kind, audience);
    if (target) navigate(target);
    return target;
  };
}

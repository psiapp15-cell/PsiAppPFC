import type { NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError } from '../../shared/errors/AppError';

type Db = Prisma.TransactionClient | typeof prisma;

/** Últimas notificações do usuário (mais recentes primeiro). */
export function listNotificationsForUser(tenantId: string, userId: string) {
  return prisma.notification.findMany({
    where: { tenantId, userId },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function markAllNotificationsRead(tenantId: string, userId: string) {
  await prisma.notification.updateMany({
    where: { tenantId, userId, read: false },
    data: { read: true },
  });
  return { ok: true };
}

/** Marca uma notificação como lida. Notificação de outro usuário → 404. */
export async function markNotificationRead(tenantId: string, userId: string, id: string) {
  const changed = await prisma.notification.updateMany({
    where: { id, tenantId, userId },
    data: { read: true },
  });
  if (changed.count === 0) throw new AppError(404, 'Notificação não encontrada.');
  return { id, read: true };
}

/**
 * Cria uma notificação interna (RF-013). Aceita o cliente da transação para que
 * a notificação seja gravada junto com a mudança que a originou.
 */
export function createNotification(
  db: Db,
  input: { tenantId: string; userId: string; type: NotificationType; title: string; message: string }
) {
  return db.notification.create({ data: input });
}

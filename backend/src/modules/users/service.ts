import { prisma } from '../../shared/prisma/prismaClient';
import { AppError } from '../../shared/errors/AppError';
import { recordAuditLog } from '../audit/service';

const publicSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  tenantId: true,
  createdAt: true,
} as const;

export function listUsers(tenantId: string) {
  return prisma.user.findMany({ where: { tenantId }, select: publicSelect });
}

export async function getUserById(tenantId: string, id: string) {
  const user = await prisma.user.findFirst({
    where: { id, tenantId },
    select: publicSelect,
  });
  if (!user) throw new AppError(404, 'Usuário não encontrado.');
  return user;
}

export async function getCurrentUser(tenantId: string, userId: string) {
  return getUserById(tenantId, userId);
}

/**
 * Direito de acesso do titular (LGPD, art. 18, II): cópia dos dados pessoais da
 * conta em JSON. Nunca inclui hash de senha nem tokens. O prontuário não entra:
 * é documento do psicólogo, e o acesso do paciente a ele segue o pedido ao
 * profissional (Resolução CFP 001/2009); fica registrado na resposta.
 */
export async function exportMyData(tenantId: string, userId: string, now = new Date()) {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      ...publicSelect,
      updatedAt: true,
      emailReminders: true,
      consents: { select: { document: true, version: true, acceptedAt: true, ip: true } },
      patientProfile: { select: { id: true, phone: true, birthDate: true, createdAt: true } },
      psychologistProfile: {
        select: {
          id: true,
          crp: true,
          specialty: true,
          approach: true,
          bio: true,
          sessionPriceCents: true,
          city: true,
          state: true,
          ageRange: true,
          careNotes: true,
          createdAt: true,
        },
      },
    },
  });
  if (!user) throw new AppError(404, 'Usuário não encontrado.');

  const profileFilter = user.patientProfile
    ? { patientId: user.patientProfile.id }
    : user.psychologistProfile
      ? { psychologistId: user.psychologistProfile.id }
      : null;

  const [appointments, sent, received, notifications, sessions, events] = await Promise.all([
    profileFilter
      ? prisma.appointment.findMany({
          where: { tenantId, ...profileFilter },
          select: {
            id: true,
            status: true,
            scheduledAt: true,
            notes: true,
            statusReason: true,
            createdAt: true,
            patient: { select: { user: { select: { name: true } } } },
            psychologist: { select: { user: { select: { name: true } } } },
          },
          orderBy: { scheduledAt: 'desc' },
        })
      : Promise.resolve([]),
    prisma.message.findMany({
      where: { tenantId, senderId: userId },
      select: { id: true, subject: true, body: true, createdAt: true, recipient: { select: { name: true } } },
    }),
    prisma.message.findMany({
      where: { tenantId, recipientId: userId },
      select: { id: true, subject: true, body: true, read: true, createdAt: true, sender: { select: { name: true } } },
    }),
    prisma.notification.findMany({
      where: { tenantId, userId },
      select: { id: true, type: true, title: true, message: true, read: true, createdAt: true },
    }),
    prisma.session.findMany({
      where: { tenantId, userId },
      select: { createdAt: true, expiresAt: true, revokedAt: true, revokedReason: true, userAgent: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
    }),
    prisma.auditLog.findMany({
      where: { tenantId, userId },
      select: { action: true, entity: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: 500,
    }),
  ]);

  await recordAuditLog({ tenantId, userId, action: 'DADOS_EXPORTADOS', entity: 'User', entityId: userId });

  return {
    generatedAt: now.toISOString(),
    user,
    appointments,
    messages: { sent, received },
    notifications,
    sessions,
    securityEvents: events,
    notes: [
      'Prontuário clínico não incluído: peça em Minha conta > Privacidade (Resolução CFP 001/2009).',
      'Senha e tokens de acesso nunca são exportados.',
    ],
  };
}

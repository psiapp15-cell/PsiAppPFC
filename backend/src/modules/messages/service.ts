import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { createNotification } from '../notifications/service';
import type { SendMessageInput } from './schemas';

/** Remetente e destinatário com o mínimo para a tela (sem e-mail). */
export const messageInclude = {
  sender: { select: { id: true, name: true, role: true } },
  recipient: { select: { id: true, name: true, role: true } },
} satisfies Prisma.MessageInclude;

/** Caixa de entrada: mensagens recebidas pelo usuário. */
export function listMessagesForUser(tenantId: string, userId: string) {
  return prisma.message.findMany({
    where: { tenantId, recipientId: userId },
    include: messageInclude,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

/** Mensagens enviadas pelo usuário. */
export function listSentMessages(tenantId: string, userId: string) {
  return prisma.message.findMany({
    where: { tenantId, senderId: userId },
    include: messageInclude,
    orderBy: { createdAt: 'desc' },
    take: 200,
  });
}

export interface MessageContact {
  id: string;
  name: string;
  role: 'PATIENT' | 'PSYCHOLOGIST';
}

/**
 * Pessoas para quem o usuário pode escrever (RNE-020): a outra parte de alguma
 * consulta registrada. Paciente vê os psicólogos; psicólogo vê os pacientes.
 */
export async function listContacts(tenantId: string, userId: string, role: string): Promise<MessageContact[]> {
  if (role !== 'PATIENT' && role !== 'PSYCHOLOGIST') return [];

  const rows = await prisma.appointment.findMany({
    where:
      role === 'PATIENT'
        ? { tenantId, patient: { userId } }
        : { tenantId, psychologist: { userId } },
    select: {
      patient: { select: { user: { select: { id: true, name: true } } } },
      psychologist: { select: { user: { select: { id: true, name: true } } } },
    },
    orderBy: { scheduledAt: 'desc' },
  });

  const contacts = new Map<string, MessageContact>();
  for (const row of rows) {
    const other = role === 'PATIENT' ? row.psychologist.user : row.patient.user;
    if (!contacts.has(other.id)) {
      contacts.set(other.id, {
        id: other.id,
        name: other.name,
        role: role === 'PATIENT' ? 'PSYCHOLOGIST' : 'PATIENT',
      });
    }
  }
  return [...contacts.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
}

/**
 * RNE-020: mensagem só entre paciente e psicólogo que tenham consulta registrada
 * entre si, dentro do mesmo tenant. Antes, qualquer usuário podia escrever para
 * qualquer outro, inclusive de outro tenant. O destinatário recebe notificação (RF-013).
 */
export async function sendMessage(tenantId: string, senderId: string, input: SendMessageInput) {
  if (input.recipientId === senderId) {
    throw new AppError(422, 'Não é possível enviar mensagem para si mesmo.');
  }

  const recipient = await prisma.user.findFirst({
    where: { id: input.recipientId, tenantId },
    select: { id: true },
  });
  if (!recipient) throw new AppError(404, 'Destinatário não encontrado.');

  const relation = await prisma.appointment.findFirst({
    where: {
      tenantId,
      OR: [
        { patient: { userId: senderId }, psychologist: { userId: input.recipientId } },
        { patient: { userId: input.recipientId }, psychologist: { userId: senderId } },
      ],
    },
    select: { id: true },
  });
  if (!relation) {
    throw new AppError(
      403,
      'Mensagens só podem ser trocadas entre paciente e psicólogo com consulta registrada.',
      { code: ErrorCodes.MENSAGEM_NAO_PERMITIDA }
    );
  }

  return prisma.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: {
        tenantId,
        senderId,
        recipientId: input.recipientId,
        subject: input.subject,
        body: input.body,
      },
      include: messageInclude,
    });

    await createNotification(tx, {
      tenantId,
      userId: input.recipientId,
      type: 'NEW_MESSAGE',
      title: 'Nova mensagem',
      message: `${message?.sender?.name ?? 'Alguém'} enviou: ${input.subject?.trim() || 'mensagem sem assunto'}.`,
    });

    return message;
  });
}

/** Marca como lida uma mensagem recebida. Mensagem de outro usuário → 404. */
export async function markMessageRead(tenantId: string, userId: string, id: string) {
  const changed = await prisma.message.updateMany({
    where: { id, tenantId, recipientId: userId },
    data: { read: true },
  });
  if (changed.count === 0) throw new AppError(404, 'Mensagem não encontrada.');
  return { id, read: true };
}

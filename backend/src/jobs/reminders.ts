import { prisma } from '../shared/prisma/prismaClient';
import { sendMail } from '../shared/email/mailer';
import { createNotification } from '../modules/notifications/service';

const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Lembrete das consultas confirmadas das próximas 24 h (RF-025). Marcar
 * `reminderSentAt` com UPDATE condicional garante um único lembrete por consulta,
 * mesmo com duas instâncias da API rodando a rotina ao mesmo tempo.
 */
export async function sendReminders(now = new Date()): Promise<number> {
  const due = await prisma.appointment.findMany({
    where: {
      status: 'CONFIRMADA',
      reminderSentAt: null,
      scheduledAt: { gt: now, lte: new Date(now.getTime() + REMINDER_WINDOW_MS) },
    },
    select: {
      id: true,
      tenantId: true,
      scheduledAt: true,
      patient: { select: { user: { select: { id: true, name: true, email: true, emailReminders: true } } } },
      psychologist: { select: { user: { select: { id: true, name: true, email: true, emailReminders: true } } } },
    },
    take: 200,
  });

  let sent = 0;
  for (const a of due) {
    const when = a.scheduledAt.toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short',
    });
    const targets = [
      { user: a.patient.user, other: a.psychologist.user.name },
      { user: a.psychologist.user, other: a.patient.user.name },
    ];
    const claimed = await prisma.$transaction(async (tx) => {
      const { count } = await tx.appointment.updateMany({
        where: { id: a.id, status: 'CONFIRMADA', reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (count === 0) return false;
      for (const t of targets) {
        await createNotification(tx, {
          tenantId: a.tenantId,
          userId: t.user.id,
          type: 'APPOINTMENT_REMINDER',
          title: 'Lembrete de consulta',
          message: `Consulta com ${t.other} em ${when}.`,
        });
      }
      return true;
    });
    if (!claimed) continue;
    sent += 1;
    await Promise.all(
      targets
        .filter((t) => t.user.emailReminders)
        .map((t) =>
          sendMail({
            to: t.user.email,
            // Sem nome do outro lado nem assunto da consulta: o e-mail pode ser lido por terceiros.
            subject: 'Lembrete: você tem um horário no PsiApp',
            text: `Olá, ${t.user.name}.\n\nSeu horário é em ${when}. Veja os detalhes no PsiApp.\n\nPara não receber lembretes, altere a opção em Minha conta.`,
          })
        )
    );
  }
  return sent;
}

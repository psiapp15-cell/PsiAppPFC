import { prisma } from '../../shared/prisma/prismaClient';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { todayLocal } from '../../shared/utils/datetime';

const DAY_MS = 86_400_000;
export const INDICATOR_DAYS = 30;

/** Percentual inteiro; null quando não há dados (a tela mostra "sem dados", não 0%). */
export function rate(part: number, total: number): number | null {
  return total === 0 ? null : Math.round((part / total) * 100);
}

/**
 * Painel do psicólogo (RF-018): contagens atuais e indicadores dos últimos 30 dias,
 * pela data da consulta. Reagendadas ficam fora do cancelamento, pois continuaram.
 */
export async function psychologistDashboard(tenantId: string, userId: string, now = new Date()) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  const today = todayLocal(now);
  // Meia-noite em São Paulo = 03:00 UTC.
  const dayStart = new Date(today.getTime() + 3 * 3_600_000);
  const periodStart = new Date(now.getTime() - INDICATOR_DAYS * DAY_MS);
  const base = { tenantId, psychologistId };

  const [todayCount, weekCount, pending, withoutOutcome, rows, slots, bookedSlots] = await Promise.all([
    prisma.appointment.count({
      where: {
        ...base,
        status: 'CONFIRMADA',
        scheduledAt: { gte: dayStart, lt: new Date(dayStart.getTime() + DAY_MS) },
      },
    }),
    prisma.appointment.count({
      where: {
        ...base,
        status: 'CONFIRMADA',
        scheduledAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 7 * DAY_MS) },
      },
    }),
    prisma.appointment.count({ where: { ...base, status: 'PENDENTE', scheduledAt: { gt: now } } }),
    prisma.appointment.count({ where: { ...base, status: 'CONFIRMADA', scheduledAt: { lte: now } } }),
    prisma.appointment.findMany({
      where: { ...base, scheduledAt: { gte: periodStart, lte: now } },
      select: { status: true, createdAt: true, respondedAt: true, lateCancellation: true },
    }),
    prisma.availability.count({
      where: { ...base, date: { gte: new Date(today.getTime() - INDICATOR_DAYS * DAY_MS), lt: today } },
    }),
    prisma.availability.count({
      where: {
        ...base,
        isBooked: true,
        date: { gte: new Date(today.getTime() - INDICATOR_DAYS * DAY_MS), lt: today },
      },
    }),
  ]);

  const done = rows.filter((r) => r.status === 'REALIZADA').length;
  const missed = rows.filter((r) => r.status === 'NAO_COMPARECEU').length;
  const cancelled = rows.filter((r) => r.status === 'CANCELADA');
  const accepted = rows.filter((r) => r.status === 'CONFIRMADA').length + done + missed + cancelled.length;
  const responseHours = rows
    .filter((r) => r.respondedAt)
    .map((r) => (r.respondedAt!.getTime() - r.createdAt.getTime()) / 3_600_000);

  return {
    today: todayCount,
    next7Days: weekCount,
    pending,
    withoutOutcome,
    indicators: {
      periodDays: INDICATOR_DAYS,
      attendanceRate: rate(done, done + missed),
      cancellationRate: rate(cancelled.length, accepted),
      lateCancellations: cancelled.filter((r) => r.lateCancellation).length,
      averageResponseHours:
        responseHours.length === 0
          ? null
          : Math.round((responseHours.reduce((a, b) => a + b, 0) / responseHours.length) * 10) / 10,
      occupancyRate: rate(bookedSlots, slots),
    },
  };
}

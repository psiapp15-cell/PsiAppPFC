/**
 * Datas de agenda.
 *
 * O horário cadastrado pelo psicólogo é guardado como data (`Availability.date`,
 * meia-noite UTC do dia) + hora local (`Availability.time`, "HH:mm").
 * A hora é interpretada no fuso America/Sao_Paulo, que não tem horário de
 * verão desde 2019 (offset fixo -03:00). Todas as datas persistidas ficam em UTC.
 */
export const CLINIC_UTC_OFFSET = '-03:00';

/** Antecedência mínima para solicitar um horário (RNE-013). */
export const MIN_BOOKING_LEAD_MS = 2 * 60 * 60 * 1000;

/** Horizonte máximo de agendamento (RNE-013). */
export const MAX_BOOKING_HORIZON_DAYS = 60;

/** Janela para cancelamento sem ser considerado tardio (RNE-015). */
export const LATE_CANCELLATION_WINDOW_MS = 24 * 60 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Combina a data do horário com a hora local e devolve o instante em UTC. */
export function slotStart(date: Date, time: string): Date {
  const day = date.toISOString().slice(0, 10);
  const result = new Date(`${day}T${time}:00${CLINIC_UTC_OFFSET}`);
  if (Number.isNaN(result.getTime())) {
    throw new Error(`Horário inválido: ${day} ${time}`);
  }
  return result;
}

/** Retorna o motivo pelo qual o início não pode ser reservado, ou null se pode. */
export function bookingWindowViolation(startsAt: Date, now: Date = new Date()): string | null {
  if (startsAt.getTime() <= now.getTime()) {
    return 'Não é possível solicitar um horário que já passou.';
  }
  if (startsAt.getTime() - now.getTime() < MIN_BOOKING_LEAD_MS) {
    return 'A solicitação exige antecedência mínima de duas horas.';
  }
  if (startsAt.getTime() - now.getTime() > MAX_BOOKING_HORIZON_DAYS * DAY_MS) {
    return `Só é possível solicitar horários nos próximos ${MAX_BOOKING_HORIZON_DAYS} dias.`;
  }
  return null;
}

/** RNE-015: cancelamento com menos de 24 h de antecedência é tardio (mas permitido). */
export function isLateCancellation(startsAt: Date, now: Date = new Date()): boolean {
  return startsAt.getTime() - now.getTime() < LATE_CANCELLATION_WINDOW_MS;
}

/** Hoje (America/Sao_Paulo) como meia-noite UTC, no mesmo formato de Availability.date. */
export function todayLocal(now: Date = new Date()): Date {
  const ymd = now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  return new Date(`${ymd}T00:00:00.000Z`);
}

/** Último dia (meia-noite UTC) dentro do horizonte de agendamento (RNE-013). */
export function horizonLocal(now: Date = new Date()): Date {
  return new Date(todayLocal(now).getTime() + MAX_BOOKING_HORIZON_DAYS * DAY_MS);
}

/** Horário que um paciente ainda pode solicitar agora (RNE-013). */
export function isBookable(slot: { date: Date; time: string }, now: Date = new Date()): boolean {
  return bookingWindowViolation(slotStart(slot.date, slot.time), now) === null;
}

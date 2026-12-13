/**
 * Datas da agenda no fuso da clínica (America/Sao_Paulo), como no backend.
 *
 * - `Availability.date` chega como meia-noite UTC do dia local (ex.: "2026-12-15T00:00:00.000Z").
 *   O dia e o dia da semana saem da parte UTC, sem conversão de fuso.
 * - `Appointment.scheduledAt` é o instante real do início em UTC e precisa ser
 *   convertido para São Paulo para mostrar data e hora.
 */
export const CLINIC_TIME_ZONE = 'America/Sao_Paulo';

export const WEEKDAYS_SHORT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const;

/** Dia da semana curto ("Seg") de uma data AAAA-MM-DD. */
export function weekdayOf(ymd: string): string {
  const d = new Date(`${ymd}T00:00:00.000Z`);
  return WEEKDAYS_SHORT[d.getUTCDay()] ?? '';
}

/** "2026-12-15T00:00:00.000Z" → "2026-12-15" (data de Availability). */
export function slotDay(iso: string): string {
  return iso.slice(0, 10);
}

/** Instante UTC → data, hora e dia da semana em São Paulo. */
export function toClinicParts(iso: string): { date: string; time: string; weekday: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: CLINIC_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return { date, time: `${get('hour')}:${get('minute')}`, weekday: weekdayOf(date) };
}

/** Hoje em São Paulo (AAAA-MM-DD), para o `min` dos campos de data. */
export function todayInClinic(now: Date = new Date()): string {
  return toClinicParts(now.toISOString()).date;
}

/** "dd/mm hh:mm" em São Paulo, para listas de mensagens e notificações. */
export function shortDateTime(iso: string): string {
  const { date, time } = toClinicParts(iso);
  const [, m, d] = date.split('-');
  return `${d}/${m} ${time}`;
}

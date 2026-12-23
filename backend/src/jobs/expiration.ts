import { sendReminders } from './reminders';
import { expireOverdue } from '../modules/appointments/service';
import { purgeExpiredSessions } from '../modules/auth/session';

/** RNE-014: a rotina de expiração roda a cada 5 minutos (doc RF-025). Também limpa sessões vencidas. */
export const EXPIRATION_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Rotina simples com setInterval, iniciada só pelo `main.ts` (não roda nos testes).
 * Expiração e lembretes usam UPDATE condicional: rodar em duas instâncias não duplica nada.
 */
export function startExpirationJob(intervalMs = EXPIRATION_INTERVAL_MS): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const count = await expireOverdue();
      if (count > 0) console.log(`[rotina] ${count} solicitação(ões) expirada(s).`);
    } catch (e) {
      console.error('[rotina] falha ao expirar solicitações:', e instanceof Error ? e.message : e);
    }
    try {
      const count = await sendReminders();
      if (count > 0) console.log(`[rotina] ${count} lembrete(s) enviado(s).`);
    } catch (e) {
      console.error('[rotina] falha ao enviar lembretes:', e instanceof Error ? e.message : e);
    }
    // Etapa 3: limpa sessões vencidas há mais de SESSION_TTL_DAYS.
    try {
      await purgeExpiredSessions();
    } catch (e) {
      console.error('[rotina] falha ao limpar sessões:', e instanceof Error ? e.message : e);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** Data local AAAA-MM-DD: as marcações valem só para o dia. */
export function todayKey(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface SelfCareState {
  /** Atividades feitas, por usuário, só do dia em `day`. */
  day: string;
  done: Record<string, string[]>;
  toggle: (userId: string, activityId: string) => void;
}

/**
 * Atividades de autocuidado marcadas pelo paciente. Ficam só neste navegador
 * (não vão para a API) e recomeçam a cada dia. Separadas por usuário para que
 * duas contas no mesmo navegador não se misturem.
 */
export const useSelfCareStore = create<SelfCareState>()(
  persist(
    (set) => ({
      day: todayKey(),
      done: {},
      toggle: (userId, activityId) =>
        set((s) => {
          const today = todayKey();
          const base = s.day === today ? s.done : {};
          const mine = base[userId] ?? [];
          const next = mine.includes(activityId)
            ? mine.filter((id) => id !== activityId)
            : [...mine, activityId];
          return { day: today, done: { ...base, [userId]: next } };
        }),
    }),
    { name: 'psiapp-autocuidado' }
  )
);

/** Atividades feitas hoje pelo usuário (vazio se o dia salvo já passou). */
export function useDoneToday(userId: string): string[] {
  return useSelfCareStore((s) => (s.day === todayKey() ? s.done[userId] ?? EMPTY : EMPTY));
}

const EMPTY: string[] = [];

import type { Modality } from './psychologist';

export interface PsychologistSlot {
  id: string;
  /** AAAA-MM-DD */
  date: string;
  weekday: string;
  /** HH:mm */
  time: string;
  modality: Modality;
  /** Horário reservado por consulta pendente ou confirmada (só a API preenche). */
  booked?: boolean;
  /** Nome do paciente da consulta ativa, quando houver. */
  bookedBy?: string;
  bookedStatus?: 'PENDENTE' | 'CONFIRMADA';
}

import type { Modality, Psychologist } from './psychologist';

/** Status da consulta (doc 17.5). Os três últimos chegaram na etapa 2. */
export type AppointmentStatus =
  | 'PENDENTE'
  | 'CONFIRMADA'
  | 'RECUSADA'
  | 'CANCELADA'
  | 'REALIZADA'
  | 'EXPIRADA'
  | 'REAGENDADA'
  | 'NAO_COMPARECEU';

export interface PatientAppointment {
  id: string;
  psychologistId: string;
  psychologistName: string;
  psychologistAvatar: string;

  patientName: string;
  patientAvatar: string;
  specialty: string;
  modality: Modality;

  /** Data local (America/Sao_Paulo), AAAA-MM-DD. */
  date: string;
  weekday: string;
  /** Hora local, HH:mm. */
  time: string;
  status: AppointmentStatus;

  createdAt: string;

  // Campos que só a API real preenche (etapa 2).
  /** Início em UTC (ISO). */
  scheduledAt?: string;
  patientId?: string;
  /** Id de usuário de cada parte (usado nas mensagens). */
  patientUserId?: string;
  psychologistUserId?: string;
  /** Motivo da última mudança de status (recusa, cancelamento, expiração...). */
  statusReason?: string | null;
  /** Cancelamento com menos de 24 h (RNE-015). */
  lateCancellation?: boolean;
  /** Preenchido quando esta consulta é um pedido de reagendamento (RNE-016). */
  originAppointmentId?: string | null;
}

export interface Appointment {
  id: string;
  psychologist: Pick<Psychologist, 'name' | 'approach' | 'avatar'>;
  date: string;
  time: string;
  modality: 'On-line' | 'Presencial';
  status?: 'Realizada' | 'Agendada' | 'Cancelada';
}

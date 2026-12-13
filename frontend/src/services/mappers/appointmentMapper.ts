import type { AppointmentStatus, PatientAppointment } from '../../types';
import { toClinicParts } from '../../utils/datetime';
import { mapModality } from './common';

/** Consulta como devolvida por /appointments/* (include do backend, sem dado clínico). */
export interface ApiAppointment {
  id: string;
  tenantId: string;
  patientId: string;
  psychologistId: string;
  availabilityId: string | null;
  status: AppointmentStatus;
  scheduledAt: string;
  notes?: string | null;
  respondedAt?: string | null;
  statusReason?: string | null;
  lateCancellation?: boolean;
  originAppointmentId?: string | null;
  createdAt: string;
  updatedAt?: string;
  psychologist: { id: string; specialty: string | null; user: { id: string; name: string } };
  patient: { id: string; user: { id: string; name: string } };
  availability: { id: string; date: string; time: string; modality: string } | null;
}

/**
 * API → modelo das telas. Data e hora saem de `scheduledAt` (UTC) convertido
 * para São Paulo. A API não tem foto de perfil: o avatar fica vazio e a tela
 * mostra a inicial do nome.
 */
export function mapApiAppointment(a: ApiAppointment): PatientAppointment {
  const { date, time, weekday } = toClinicParts(a.scheduledAt);
  return {
    id: a.id,
    psychologistId: a.psychologist.id,
    psychologistName: a.psychologist.user.name,
    psychologistAvatar: '',
    patientName: a.patient.user.name,
    patientAvatar: '',
    specialty: a.psychologist.specialty ?? 'Psicologia clínica',
    modality: mapModality(a.availability?.modality),
    date,
    weekday,
    time,
    status: a.status,
    createdAt: a.createdAt,
    scheduledAt: a.scheduledAt,
    patientId: a.patient.id,
    patientUserId: a.patient.user.id,
    psychologistUserId: a.psychologist.user.id,
    statusReason: a.statusReason ?? null,
    lateCancellation: a.lateCancellation ?? false,
    originAppointmentId: a.originAppointmentId ?? null,
  };
}

export function mapApiAppointments(list: ApiAppointment[]): PatientAppointment[] {
  return list.map(mapApiAppointment);
}

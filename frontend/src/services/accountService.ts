import { USE_MOCKS } from '../config/runtime';
import { currentPatient, currentPsychologist } from '../mocks/data';
import { roleFromPath } from '../utils/demoAuth';
import type { AppointmentStatus, PatientAppointment } from '../types';
import { apiRequest } from './apiClient';
import { ApiError, delay } from './http';
import { listAppointments, listPsychologistAppointments } from './appointmentService';
import { mapApiAppointment, type ApiAppointment } from './mappers/appointmentMapper';

export interface ProfessionalProfile {
  crp: string;
  specialty: string | null;
  approach: string | null;
  bio: string | null;
  sessionPriceCents: number | null;
  city: string | null;
  state: string | null;
  ageRange: string | null;
  careNotes: string | null;
}

export interface Account {
  id: string;
  name: string;
  email: string;
  emailReminders: boolean;
  patientProfile: { phone: string | null; birthDate: string | null } | null;
  psychologistProfile: ProfessionalProfile | null;
  pendingDocuments: string[];
}

export type AccountUpdate = Partial<
  { name: string; emailReminders: boolean; phone: string | null } & Omit<ProfessionalProfile, 'crp'>
>;

export interface RecordRequest {
  id: string;
  createdAt: string;
  dueAt: string;
  answeredAt: string | null;
  psychologistId: string;
  patient: { user: { name: string } };
  psychologist: { user: { name: string } };
}

export interface PatientBond {
  id: string;
  status: 'ACTIVE' | 'ENDED';
  startedAt: string | null;
  psychologistId: string;
  psychologist: { specialty: string | null; user: { name: string } };
}

export interface DashboardSummary {
  today: number;
  next7Days: number;
  pending: number;
  withoutOutcome: number;
  indicators: {
    periodDays: number;
    attendanceRate: number | null;
    cancellationRate: number | null;
    lateCancellations: number;
    averageResponseHours: number | null;
    occupancyRate: number | null;
  };
}

function needsApi<T>(): Promise<T> {
  return Promise.reject(new ApiError('Indisponível no modo demonstração.', { status: 422 }));
}

// Modo demonstração: alterações ficam em memória, separadas por perfil.
const demoEdits: Record<string, AccountUpdate> = {};
function demoAccount(): Account {
  const isPsychologist = roleFromPath() === 'psychologist';
  const user = isPsychologist ? currentPsychologist : currentPatient;
  const { name, emailReminders, phone, ...professional } = demoEdits[user.id] ?? {};
  return {
    id: user.id,
    name: name ?? user.name,
    email: user.email,
    emailReminders: emailReminders ?? true,
    patientProfile: isPsychologist ? null : { phone: phone ?? null, birthDate: '1995-03-20' },
    psychologistProfile: isPsychologist
      ? {
          crp: 'CRP 06/123456',
          specialty: 'Ansiedade',
          approach: 'Terapia Cognitivo-Comportamental',
          bio: null,
          sessionPriceCents: 15000,
          city: 'Anápolis',
          state: 'GO',
          ageRange: 'Adultos',
          careNotes: null,
          ...professional,
        }
      : null,
    pendingDocuments: [],
  };
}

export function getAccount(): Promise<Account> {
  return USE_MOCKS ? delay(demoAccount(), 200) : apiRequest('/users/me/account');
}

export function updateAccount(input: AccountUpdate): Promise<Account> {
  if (!USE_MOCKS) return apiRequest('/users/me', { method: 'PATCH', body: input });
  const { id } = demoAccount();
  demoEdits[id] = { ...demoEdits[id], ...input };
  return delay(demoAccount(), 200);
}

export function acceptTerms(): Promise<unknown> {
  return USE_MOCKS ? delay(undefined, 100) : apiRequest('/users/me/consents', { method: 'POST' });
}

export function deleteAccount(password: string): Promise<void> {
  return USE_MOCKS ? needsApi() : apiRequest('/users/me', { method: 'DELETE', body: { password } });
}

export function forgotPassword(email: string): Promise<{ message: string }> {
  return USE_MOCKS
    ? needsApi()
    : apiRequest('/auth/forgot-password', { method: 'POST', body: { email }, auth: false });
}

export function resetPassword(token: string, newPassword: string): Promise<void> {
  return USE_MOCKS
    ? needsApi()
    : apiRequest('/auth/reset-password', { method: 'POST', body: { token, newPassword }, auth: false });
}

export function listRecordRequests(): Promise<RecordRequest[]> {
  return USE_MOCKS ? delay([], 200) : apiRequest('/users/me/record-requests');
}

export function requestRecord(psychologistId: string): Promise<RecordRequest> {
  return USE_MOCKS ? needsApi() : apiRequest('/users/me/record-requests', { method: 'POST', body: { psychologistId } });
}

export function answerRecordRequest(id: string): Promise<unknown> {
  return USE_MOCKS ? needsApi() : apiRequest(`/users/me/record-requests/${id}/answer`, { method: 'PATCH' });
}

export function listMyBonds(): Promise<PatientBond[]> {
  return USE_MOCKS ? delay([], 200) : apiRequest('/therapeutic-bonds/mine');
}

export function endMyBond(psychologistId: string, reason?: string): Promise<unknown> {
  return USE_MOCKS
    ? needsApi()
    : apiRequest(`/therapeutic-bonds/psychologists/${psychologistId}/end`, {
        method: 'PATCH',
        body: reason ? { reason } : {},
      });
}

export function getDashboardSummary(): Promise<DashboardSummary> {
  return USE_MOCKS ? needsApi() : apiRequest('/dashboard/psychologist');
}

/* ---------------- Histórico (RF-008) ---------------- */

export const HISTORY_PAGE_SIZE = 10;
export const HISTORY_STATUSES: AppointmentStatus[] = [
  'REALIZADA',
  'NAO_COMPARECEU',
  'CANCELADA',
  'RECUSADA',
  'REAGENDADA',
  'EXPIRADA',
];

export interface HistoryFilters {
  status: string;
  from: string;
  to: string;
  patientId: string;
}

export interface HistoryPage {
  items: PatientAppointment[];
  total: number;
}

export async function listHistory(f: HistoryFilters, page: number): Promise<HistoryPage> {
  if (!USE_MOCKS) {
    const res = await apiRequest<{ items: ApiAppointment[]; total: number }>('/appointments/history', {
      query: { ...f, page, pageSize: HISTORY_PAGE_SIZE },
    });
    return { items: res.items.map(mapApiAppointment), total: res.total };
  }
  const all = await (roleFromPath() === 'psychologist' ? listPsychologistAppointments() : listAppointments());
  const rows = all.filter(
    (a) =>
      HISTORY_STATUSES.includes(a.status) &&
      (!f.status || a.status === f.status) &&
      (!f.from || a.date >= f.from) &&
      (!f.to || a.date <= f.to)
  );
  return { items: rows.slice((page - 1) * HISTORY_PAGE_SIZE, page * HISTORY_PAGE_SIZE), total: rows.length };
}

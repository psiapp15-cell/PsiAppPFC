import type { AppointmentStatus } from '../types';
import { apiRequest } from './apiClient';

// Área da clínica (RF-023 e RF-024). Só existe com a API: não há perfil demonstração.
export interface Clinic {
  id: string;
  name: string;
  professionals: {
    id: string;
    crp: string;
    specialty: string | null;
    active: boolean;
    upcomingAppointments: number;
    user: { name: string; email: string };
  }[];
  invites: { id: string; email: string; expiresAt: string; expired: boolean }[];
}

export interface AgendaItem {
  id: string;
  scheduledAt: string;
  status: AppointmentStatus;
  availability: { modality: string } | null;
  psychologist: { user: { name: string } };
  patient: { user: { name: string } };
}

export interface AuditFilters {
  action: string;
  from: string;
  to: string;
}

export interface AuditPage {
  items: {
    id: string;
    action: string;
    entity: string;
    createdAt: string;
    user: { name: string; role: string } | null;
  }[];
  total: number;
  pageSize: number;
}

export interface RegisterClinicRequest {
  clinicName: string;
  name: string;
  email: string;
  password: string;
  acceptTerms: boolean;
}

export const registerClinic = (body: RegisterClinicRequest) =>
  apiRequest('/auth/register-clinic', { method: 'POST', body, auth: false });
export const getClinic = () => apiRequest<Clinic>('/tenants/me');
export const inviteProfessional = (email: string) =>
  apiRequest<{ link: string; emailSent: boolean }>('/tenants/me/invites', { method: 'POST', body: { email } });
export const revokeInvite = (id: string) => apiRequest<void>(`/tenants/me/invites/${id}`, { method: 'DELETE' });
export const setProfessionalActive = (id: string, active: boolean) =>
  apiRequest(`/tenants/me/professionals/${id}`, { method: 'PATCH', body: { active } });
export const getAgenda = (from: string, days: number) =>
  apiRequest<AgendaItem[]>('/tenants/me/agenda', { query: { from, days } });
export const getAudit = (f: AuditFilters, page: number) =>
  apiRequest<AuditPage>('/audit', { query: { ...f, page } });
export const exportAudit = (f: AuditFilters) => apiRequest<string>('/audit/export', { query: { ...f }, raw: true });

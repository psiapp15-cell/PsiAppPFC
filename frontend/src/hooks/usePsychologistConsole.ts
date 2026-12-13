import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  acceptAppointment,
  cancelAppointment,
  listPsychologistAppointments,
  registerOutcome,
  rejectAppointment,
  type AppointmentOutcome,
} from '../services/appointmentService';
import {
  addSlot,
  listSlots,
  removeSlot,
  updateSlot,
  type SlotInput,
} from '../services/availabilityService';
import { listNotifications, markAllRead, markRead } from '../services/notificationService';
import { USE_MOCKS } from '../config/runtime';
import { invalidateAppointmentData } from './useAppointments';

const APPTS = ['psy-appointments'];
const SLOTS = ['psy-slots'];
const NOTIFS = (audience: string) => ['notifications', audience];

/** Em modo API, as notificações são atualizadas a cada 30 s (sem tempo real nesta fase). */
const NOTIFICATION_POLL_MS = USE_MOCKS ? false : 30_000;

/* ----------------------------- Consultas ----------------------------- */

export function usePsychologistAppointments() {
  return useQuery({ queryKey: APPTS, queryFn: listPsychologistAppointments });
}

export function useAcceptAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => acceptAppointment(id),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

export function useRejectAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; reason?: string }) => rejectAppointment(vars.id, vars.reason),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

/** Cancelamento pelo psicólogo (RF-007). */
export function usePsychologistCancel() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; reason?: string }) => cancelAppointment(vars.id, vars.reason),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

/** Desfecho da consulta (RF-019): REALIZADA ou NAO_COMPARECEU. */
export function useRegisterOutcome() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; outcome: AppointmentOutcome }) =>
      registerOutcome(vars.id, vars.outcome),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

/* -------------------------- Disponibilidade --------------------------- */

export function useSlots() {
  return useQuery({ queryKey: SLOTS, queryFn: listSlots });
}

function useSlotMutation<V>(fn: (vars: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: SLOTS });
      qc.invalidateQueries({ queryKey: ['psychologist'] });
      qc.invalidateQueries({ queryKey: ['psychologists'] });
    },
  });
}

export function useAddSlot() {
  return useSlotMutation((input: SlotInput) => addSlot(input));
}

export function useUpdateSlot() {
  return useSlotMutation((vars: { id: string; input: SlotInput }) => updateSlot(vars.id, vars.input));
}

export function useRemoveSlot() {
  return useSlotMutation((id: string) => removeSlot(id));
}

/* --------------------------- Notificações ----------------------------- */

export function useNotifications(audience: 'psychologist' | 'patient') {
  return useQuery({
    queryKey: NOTIFS(audience),
    queryFn: () => listNotifications(audience),
    refetchInterval: NOTIFICATION_POLL_MS,
  });
}

export function useMarkNotificationsRead(audience: 'psychologist' | 'patient') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => markAllRead(audience),
    onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFS(audience) }),
  });
}

export function useMarkNotificationRead(audience: 'psychologist' | 'patient') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => markRead(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: NOTIFS(audience) }),
  });
}

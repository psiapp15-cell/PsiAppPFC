import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import {
  cancelAppointment,
  createAppointmentRequest,
  listAppointments,
  rescheduleAppointment,
  type CreateAppointmentInput,
  type RescheduleInput,
} from '../services/appointmentService';

const KEY = ['appointments'];

/** Tudo que muda quando uma consulta muda de status (listas, horários livres e avisos). */
export function invalidateAppointmentData(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: KEY });
  qc.invalidateQueries({ queryKey: ['psy-appointments'] });
  qc.invalidateQueries({ queryKey: ['psy-slots'] });
  qc.invalidateQueries({ queryKey: ['psychologist'] });
  qc.invalidateQueries({ queryKey: ['psychologists'] });
  qc.invalidateQueries({ queryKey: ['notifications'] });
  qc.invalidateQueries({ queryKey: ['history'] });
  qc.invalidateQueries({ queryKey: ['psy-dashboard'] });
  qc.invalidateQueries({ queryKey: ['my-bonds'] });
}

export function useAppointments() {
  return useQuery({ queryKey: KEY, queryFn: listAppointments });
}

export function useCreateAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateAppointmentInput) => createAppointmentRequest(input),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

export function useCancelAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; reason?: string }) => cancelAppointment(vars.id, vars.reason),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

/** RNE-016: pede novo horário para uma consulta confirmada. */
export function useRescheduleAppointment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: RescheduleInput) => rescheduleAppointment(input),
    onSuccess: () => invalidateAppointmentData(qc),
  });
}

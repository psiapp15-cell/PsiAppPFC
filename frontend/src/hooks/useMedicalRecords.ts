import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createRecordEntry,
  endTherapeuticBond,
  getPatientRecord,
  listRecordPatients,
} from '../services/medicalRecordService';
import type { CreateRecordRequest } from '../types';

const PATIENTS = ['medical-records', 'patients'];
const RECORD = (patientId: string) => ['medical-records', 'record', patientId];

export function useRecordPatients() {
  return useQuery({ queryKey: PATIENTS, queryFn: listRecordPatients });
}

/** Conteúdo clínico: sem cache entre telas (cada abertura é um acesso auditado). */
export function usePatientRecord(patientId: string | null) {
  return useQuery({
    queryKey: RECORD(patientId ?? ''),
    queryFn: () => getPatientRecord(patientId!),
    enabled: !!patientId,
    gcTime: 0,
    retry: false,
  });
}

export function useCreateRecordEntry(patientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRecordRequest) => createRecordEntry(patientId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: RECORD(patientId) });
      qc.invalidateQueries({ queryKey: PATIENTS });
    },
  });
}

export function useEndBond(patientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reason?: string) => endTherapeuticBond(patientId, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['medical-records'] }),
  });
}

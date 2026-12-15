// Prontuário (RF-015, etapa 4). Mesmo formato da API em /medical-records.

export type BondStatus = 'ACTIVE' | 'INACTIVE' | 'ENDED';

export interface RecordPatient {
  patientId: string;
  patientName: string;
  bondStatus: BondStatus;
  bondStartedAt: string | null;
  bondEndedAt: string | null;
  entryCount: number;
  lastEntryAt: string | null;
}

export interface RecordAddendum {
  id: string;
  content: string;
  createdAt: string;
}

export interface RecordEntry extends RecordAddendum {
  addenda: RecordAddendum[];
}

export interface PatientRecord {
  patientId: string;
  patientName: string;
  bondStatus: BondStatus;
  canWrite: boolean;
  entries: RecordEntry[];
}

export interface CreateRecordRequest {
  content: string;
  /** Presente = adendo ao registro indicado. */
  addendumOfId?: string;
}

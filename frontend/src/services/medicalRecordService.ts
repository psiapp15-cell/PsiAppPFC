import { USE_MOCKS } from '../config/runtime';
import { apiRequest } from './apiClient';
import { ApiError, delay } from './http';
import { linkedPatients } from '../mocks/data';
import type {
  BondStatus,
  CreateRecordRequest,
  PatientRecord,
  RecordAddendum,
  RecordPatient,
} from '../types';

/**
 * Prontuário (RF-015).
 *
 * Modo API: GET /medical-records/patients, GET /medical-records/patients/:id e
 * POST /medical-records/patients/:id. A API cifra o conteúdo, confere o vínculo
 * terapêutico e audita cada acesso; o front só exibe.
 *
 * Modo demonstração: registros em memória. A terceira paciente tem vínculo
 * encerrado para mostrar o prontuário só leitura.
 */

export const MAX_RECORD_LENGTH = 10_000;

interface MockRow extends RecordAddendum {
  patientId: string;
  addendumOfId: string | null;
}

const mockBond: Record<string, BondStatus> = Object.fromEntries(
  linkedPatients.map((p, i) => [p.id, i === linkedPatients.length - 1 ? 'ENDED' : 'ACTIVE'])
);

const mockRows: MockRow[] = [
  {
    id: 'mr1',
    patientId: 'pt1',
    addendumOfId: null,
    createdAt: '2026-11-24T14:50:00.000Z',
    content:
      'Sessão 7. Paciente relata episódios de ansiedade antes de reuniões de trabalho. ' +
      'Trabalhada técnica de respiração diafragmática; combinado registro diário dos episódios.',
  },
  {
    id: 'mr2',
    patientId: 'pt1',
    addendumOfId: 'mr1',
    createdAt: '2026-11-25T09:10:00.000Z',
    content: 'Adendo: frequência relatada é de 3 a 4 episódios por semana (e não diária).',
  },
  {
    id: 'mr3',
    patientId: 'pt1',
    addendumOfId: null,
    createdAt: '2026-12-08T14:50:00.000Z',
    content:
      'Sessão 8. Registro diário trazido; episódios reduziram para 2 na semana. ' +
      'Iniciada reestruturação cognitiva sobre medo de avaliação.',
  },
  {
    id: 'mr4',
    patientId: 'pt3',
    addendumOfId: null,
    createdAt: '2026-06-02T16:00:00.000Z',
    content: 'Sessão de encerramento. Objetivos combinados atingidos; alta por acordo mútuo.',
  },
];

function mockRecord(patientId: string): PatientRecord {
  const patient = linkedPatients.find((p) => p.id === patientId);
  const status = mockBond[patientId];
  if (!patient || !status) {
    throw new ApiError('Paciente sem vínculo terapêutico com você.', {
      status: 404,
      code: 'VINCULO_INEXISTENTE',
    });
  }
  const rows = mockRows
    .filter((r) => r.patientId === patientId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const strip = ({ id, content, createdAt }: MockRow): RecordAddendum => ({ id, content, createdAt });
  return {
    patientId,
    patientName: patient.name,
    bondStatus: status,
    canWrite: status === 'ACTIVE',
    entries: rows
      .filter((r) => !r.addendumOfId)
      .map((r) => ({ ...strip(r), addenda: rows.filter((a) => a.addendumOfId === r.id).map(strip) })),
  };
}

export async function listRecordPatients(): Promise<RecordPatient[]> {
  if (!USE_MOCKS) return apiRequest<RecordPatient[]>('/medical-records/patients');
  return delay(
    linkedPatients.map((p) => {
      const rows = mockRows.filter((r) => r.patientId === p.id);
      const last = rows.map((r) => r.createdAt).sort().slice(-1)[0] ?? null;
      return {
        patientId: p.id,
        patientName: p.name,
        bondStatus: mockBond[p.id],
        bondStartedAt: p.since,
        bondEndedAt: null,
        entryCount: rows.length,
        lastEntryAt: last,
      };
    }),
    250
  );
}

export async function getPatientRecord(patientId: string): Promise<PatientRecord> {
  if (!USE_MOCKS) {
    return apiRequest<PatientRecord>(`/medical-records/patients/${encodeURIComponent(patientId)}`);
  }
  return delay(null).then(() => mockRecord(patientId));
}

/**
 * Encerra o vínculo (RF-020): o prontuário fica só leitura. A API recusa (409)
 * quando há consulta pendente ou confirmada por acontecer com o paciente.
 */
export async function endTherapeuticBond(patientId: string, reason?: string): Promise<void> {
  if (!USE_MOCKS) {
    await apiRequest(`/therapeutic-bonds/patients/${encodeURIComponent(patientId)}/end`, {
      method: 'PATCH',
      body: { reason: reason?.trim() || undefined },
    });
    return;
  }
  const status = mockBond[patientId];
  if (!status) {
    throw new ApiError('Paciente sem vínculo terapêutico com você.', { status: 404 });
  }
  if (status === 'ENDED') {
    throw new ApiError('Este vínculo já está encerrado.', { status: 422 });
  }
  mockBond[patientId] = 'ENDED';
  return delay(undefined, 300);
}

export async function createRecordEntry(
  patientId: string,
  input: CreateRecordRequest
): Promise<RecordAddendum> {
  const content = input.content.trim();
  if (!content) throw new ApiError('Escreva o registro.', { status: 400 });
  if (content.length > MAX_RECORD_LENGTH) {
    throw new ApiError('O registro pode ter no máximo 10.000 caracteres.', { status: 400 });
  }
  if (!USE_MOCKS) {
    return apiRequest<RecordAddendum>(`/medical-records/patients/${encodeURIComponent(patientId)}`, {
      method: 'POST',
      body: { content, addendumOfId: input.addendumOfId },
    });
  }
  const record = mockRecord(patientId);
  if (!record.canWrite) {
    throw new ApiError('O vínculo com este paciente não está ativo; o prontuário fica só para leitura.', {
      status: 422,
      code: 'VINCULO_INATIVO',
    });
  }
  if (input.addendumOfId && !record.entries.some((e) => e.id === input.addendumOfId)) {
    throw new ApiError('Registro original não encontrado neste prontuário.', { status: 404 });
  }
  const row: MockRow = {
    id: `mr${Date.now()}`,
    patientId,
    addendumOfId: input.addendumOfId ?? null,
    createdAt: new Date().toISOString(),
    content,
  };
  mockRows.push(row);
  return delay({ id: row.id, content: row.content, createdAt: row.createdAt }, 300);
}

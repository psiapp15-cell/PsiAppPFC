import type { TherapeuticBondStatus } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { decryptRecord, encryptRecord } from '../../shared/crypto/medical-record-cipher';
import { recordAuditLog } from '../audit/service';
import type { CreateRecordInput } from './schemas';

/**
 * Prontuário (RF-015, RNF-009). Acesso com quatro verificações:
 *
 * 1. token válido (JwtAuthGuard);
 * 2. papel PSYCHOLOGIST (RolesGuard; o administrador não lê conteúdo clínico);
 * 3. tenant vindo do token: toda consulta filtra por `tenantId`;
 * 4. vínculo terapêutico do próprio psicólogo com o paciente. Ler aceita vínculo
 *    ativo, inativo ou encerrado (o histórico precisa continuar guardado);
 *    escrever exige vínculo ACTIVE.
 *
 * Registros são imutáveis: não há edição nem exclusão; correção vira adendo.
 * Toda leitura e escrita gera AuditLog (sem conteúdo clínico no metadata). Se a
 * auditoria falhar, a operação falha junto.
 */

const READABLE: TherapeuticBondStatus[] = ['ACTIVE', 'INACTIVE', 'ENDED'];

interface Bond {
  id: string;
  status: TherapeuticBondStatus;
  patientId: string;
  psychologistId: string;
}

async function requireBond(
  tenantId: string,
  userId: string,
  patientId: string,
  mode: 'read' | 'write'
): Promise<Bond> {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  const bond = await prisma.therapeuticBond.findFirst({
    where: { tenantId, patientId, psychologistId },
    select: { id: true, status: true, patientId: true, psychologistId: true },
  });
  // 404 em vez de 403: não confirma se o paciente existe para quem não tem vínculo.
  if (!bond || !READABLE.includes(bond.status)) {
    throw new AppError(404, 'Paciente sem vínculo terapêutico com você.', {
      code: ErrorCodes.VINCULO_INEXISTENTE,
    });
  }
  if (mode === 'write' && bond.status !== 'ACTIVE') {
    throw new AppError(422, 'O vínculo com este paciente não está ativo; o prontuário fica só para leitura.', {
      code: ErrorCodes.VINCULO_INATIVO,
    });
  }
  return bond;
}

/** Pacientes com vínculo (exceto pendente) e o resumo do prontuário de cada um. */
export async function listRecordPatients(tenantId: string, userId: string) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  const bonds = await prisma.therapeuticBond.findMany({
    where: { tenantId, psychologistId, status: { in: READABLE } },
    select: {
      id: true,
      status: true,
      startedAt: true,
      endedAt: true,
      patientId: true,
      patient: { select: { user: { select: { name: true } } } },
      _count: { select: { medicalRecords: true } },
      medicalRecords: { select: { createdAt: true }, orderBy: { createdAt: 'desc' }, take: 1 },
    },
    orderBy: { startedAt: 'desc' },
  });

  return bonds.map((b) => ({
    patientId: b.patientId,
    patientName: b.patient.user.name,
    bondStatus: b.status,
    bondStartedAt: b.startedAt,
    bondEndedAt: b.endedAt,
    entryCount: b._count.medicalRecords,
    lastEntryAt: b.medicalRecords[0]?.createdAt ?? null,
  }));
}

/** Registros do paciente, do mais antigo ao mais novo, com adendos aninhados. */
export async function getPatientRecord(tenantId: string, userId: string, patientId: string) {
  const bond = await requireBond(tenantId, userId, patientId, 'read');

  const [patient, rows] = await Promise.all([
    prisma.patientProfile.findFirst({
      where: { id: patientId, tenantId },
      select: { id: true, user: { select: { name: true } } },
    }),
    prisma.medicalRecord.findMany({
      where: { tenantId, bondId: bond.id },
      select: { id: true, content: true, addendumOfId: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    }),
  ]);

  await recordAuditLog({
    tenantId,
    userId,
    action: 'MEDICAL_RECORD_READ',
    entity: 'MedicalRecord',
    entityId: bond.id,
    metadata: { patientId, entries: rows.length },
  });

  const ctx = { tenantId, bondId: bond.id };
  const decoded = rows.map((r) => ({
    id: r.id,
    content: decryptRecord(r.content, ctx),
    addendumOfId: r.addendumOfId,
    createdAt: r.createdAt,
  }));
  const entries = decoded
    .filter((r) => !r.addendumOfId)
    .map(({ addendumOfId: _ignored, ...r }) => ({
      ...r,
      addenda: decoded
        .filter((a) => a.addendumOfId === r.id)
        .map(({ addendumOfId: _a, ...a }) => a),
    }));

  return {
    patientId,
    patientName: patient?.user.name ?? '',
    bondStatus: bond.status,
    canWrite: bond.status === 'ACTIVE',
    entries,
  };
}

/** Novo registro (ou adendo). O autor e o vínculo vêm do token, nunca do corpo. */
export async function createRecordEntry(
  tenantId: string,
  userId: string,
  patientId: string,
  input: CreateRecordInput
) {
  const bond = await requireBond(tenantId, userId, patientId, 'write');

  if (input.addendumOfId) {
    const original = await prisma.medicalRecord.findFirst({
      where: { id: input.addendumOfId, tenantId, bondId: bond.id },
      select: { id: true, addendumOfId: true },
    });
    if (!original) throw new AppError(404, 'Registro original não encontrado neste prontuário.');
    if (original.addendumOfId) {
      throw new AppError(422, 'Adendos se aplicam ao registro original, não a outro adendo.');
    }
  }

  const created = await prisma.medicalRecord.create({
    data: {
      tenantId,
      bondId: bond.id,
      patientId: bond.patientId,
      psychologistId: bond.psychologistId,
      addendumOfId: input.addendumOfId ?? null,
      content: encryptRecord(input.content, { tenantId, bondId: bond.id }),
    },
    select: { id: true, addendumOfId: true, createdAt: true },
  });

  await recordAuditLog({
    tenantId,
    userId,
    action: input.addendumOfId ? 'MEDICAL_RECORD_ADDENDUM' : 'MEDICAL_RECORD_CREATE',
    entity: 'MedicalRecord',
    entityId: created.id,
    metadata: { patientId, bondId: bond.id, addendumOfId: input.addendumOfId ?? null },
  });

  return { ...created, content: input.content };
}

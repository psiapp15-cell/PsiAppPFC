import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';
import { createNotification } from '../notifications/service';
import { recordAuditLog } from '../audit/service';
import type { EndBondInput } from './schemas';

export function listBonds(tenantId: string) {
  return prisma.therapeuticBond.findMany({ where: { tenantId } });
}

export function listBondsByPsychologist(tenantId: string, psychologistId: string) {
  return prisma.therapeuticBond.findMany({ where: { tenantId, psychologistId } });
}

/**
 * Encerramento do vínculo pelo psicólogo (RF-020). O prontuário fica só leitura.
 * Não encerra com consulta pendente ou confirmada ainda por acontecer: o
 * psicólogo resolve essas consultas antes. Um novo aceite de consulta reativa
 * o vínculo (appointments/service.ts, RNE-019).
 */
export async function endBond(
  tenantId: string,
  userId: string,
  patientId: string,
  input: EndBondInput,
  now: Date = new Date()
) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);

  const result = await prisma.$transaction(async (tx) => {
    const bond = await tx.therapeuticBond.findFirst({
      where: { tenantId, patientId, psychologistId },
      select: {
        id: true,
        status: true,
        patient: { select: { userId: true } },
        psychologist: { select: { user: { select: { name: true } } } },
      },
    });
    if (!bond || bond.status === 'PENDING') {
      throw new AppError(404, 'Paciente sem vínculo terapêutico com você.', {
        code: ErrorCodes.VINCULO_INEXISTENTE,
      });
    }
    if (bond.status === 'ENDED') {
      throw new AppError(422, 'Este vínculo já está encerrado.', { code: ErrorCodes.TRANSICAO_INVALIDA });
    }

    const upcoming = await tx.appointment.count({
      where: {
        tenantId,
        patientId,
        psychologistId,
        status: { in: ['PENDENTE', 'CONFIRMADA'] },
        scheduledAt: { gt: now },
      },
    });
    if (upcoming > 0) {
      throw new AppError(
        409,
        'Há consultas pendentes ou confirmadas com este paciente. Cancele ou recuse antes de encerrar o vínculo.',
        { code: ErrorCodes.VINCULO_COM_CONSULTAS, details: { upcoming } }
      );
    }

    const changed = await tx.therapeuticBond.updateMany({
      where: { id: bond.id, tenantId, status: bond.status },
      data: { status: 'ENDED', endedAt: now },
    });
    if (changed.count === 0) {
      throw new AppError(409, 'O vínculo foi alterado por outra operação. Recarregue a página.', {
        code: ErrorCodes.ALTERACAO_CONCORRENTE,
      });
    }

    await createNotification(tx, {
      tenantId,
      userId: bond.patient.userId,
      type: 'SYSTEM',
      title: 'Acompanhamento encerrado',
      message: `${bond.psychologist.user.name} encerrou o acompanhamento terapêutico.`,
    });

    return { bondId: bond.id };
  });

  await recordAuditLog({
    tenantId,
    userId,
    action: 'THERAPEUTIC_BOND_END',
    entity: 'TherapeuticBond',
    entityId: result.bondId,
    // O motivo fica só na auditoria: o paciente recebe aviso neutro.
    metadata: { patientId, reason: input.reason || null },
  });

  return { patientId, status: 'ENDED' as const, endedAt: now };
}

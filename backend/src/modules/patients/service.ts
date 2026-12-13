import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError } from '../../shared/errors/AppError';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';

const include = { user: { select: { id: true, name: true, email: true } } } as const;

/**
 * Psicólogo enxerga só pacientes com quem tem consulta registrada (antes via o
 * tenant inteiro). Administrador enxerga todos do tenant (dado administrativo,
 * sem prontuário).
 */
async function scope(tenantId: string, userId: string, role: string): Promise<Prisma.PatientProfileWhereInput> {
  if (role === 'ADMIN') return { tenantId };
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  return { tenantId, appointments: { some: { psychologistId } } };
}

export async function listPatients(tenantId: string, userId: string, role: string) {
  return prisma.patientProfile.findMany({ where: await scope(tenantId, userId, role), include });
}

export async function getPatientById(tenantId: string, userId: string, role: string, id: string) {
  const profile = await prisma.patientProfile.findFirst({
    where: { id, ...(await scope(tenantId, userId, role)) },
    include,
  });
  if (!profile) throw new AppError(404, 'Paciente não encontrado.');
  return profile;
}

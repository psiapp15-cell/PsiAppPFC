import type { Prisma } from '@prisma/client';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError } from '../../shared/errors/AppError';
import { requirePsychologistProfileId } from '../../shared/auth/profiles';

/**
 * Minimização (LGPD): o psicólogo vê só identificação (nome); telefone, data de
 * nascimento e e-mail ficam com o administrador, que cuida do cadastro.
 */
const psychologistView = {
  id: true,
  tenantId: true,
  userId: true,
  createdAt: true,
  user: { select: { id: true, name: true } },
} as const;
const adminView = {
  ...psychologistView,
  phone: true,
  birthDate: true,
  user: { select: { id: true, name: true, email: true } },
} as const;
const viewFor = (role: string) => (role === 'ADMIN' ? adminView : psychologistView);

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
  return prisma.patientProfile.findMany({ where: await scope(tenantId, userId, role), select: viewFor(role) });
}

export async function getPatientById(tenantId: string, userId: string, role: string, id: string) {
  const profile = await prisma.patientProfile.findFirst({
    where: { id, ...(await scope(tenantId, userId, role)) },
    select: viewFor(role),
  });
  if (!profile) throw new AppError(404, 'Paciente não encontrado.');
  return profile;
}

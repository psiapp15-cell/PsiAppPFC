import { prisma } from '../prisma/prismaClient';
import { AppError } from '../errors/AppError';

/**
 * Resolve o perfil de paciente do usuário autenticado.
 * O id do paciente nunca deve vir do corpo da requisição (evita IDOR).
 */
export async function requirePatientProfileId(tenantId: string, userId: string): Promise<string> {
  const profile = await prisma.patientProfile.findFirst({
    where: { tenantId, userId },
    select: { id: true },
  });
  if (!profile) throw new AppError(403, 'Perfil de paciente não encontrado para este usuário.');
  return profile.id;
}

/** Resolve o perfil de psicólogo do usuário autenticado. */
export async function requirePsychologistProfileId(
  tenantId: string,
  userId: string
): Promise<string> {
  const profile = await prisma.psychologistProfile.findFirst({
    where: { tenantId, userId },
    select: { id: true },
  });
  if (!profile) throw new AppError(403, 'Perfil de psicólogo não encontrado para este usuário.');
  return profile.id;
}

import { prisma } from '../../shared/prisma/prismaClient';
import { AppError } from '../../shared/errors/AppError';

const tenantSelect = { id: true, name: true, slug: true, createdAt: true } as const;

export function getTenant(id: string) {
  return prisma.tenant.findUnique({ where: { id }, select: tenantSelect });
}

export async function createTenant(input: { name: string; slug: string }) {
  const exists = await prisma.tenant.findUnique({ where: { slug: input.slug } });
  if (exists) throw new AppError(409, 'Slug de tenant já existe.');
  return prisma.tenant.create({ data: input, select: tenantSelect });
}

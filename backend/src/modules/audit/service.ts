import { z } from 'zod';
import { prisma } from '../../shared/prisma/prismaClient';

export const auditQuerySchema = z
  .object({
    action: z.string().trim().max(60).optional(),
    entity: z.string().trim().max(60).optional(),
    userId: z.string().trim().max(60).optional(),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
  })
  .strict();
export type AuditQuery = z.infer<typeof auditQuerySchema>;

function auditWhere(tenantId: string, q: AuditQuery) {
  return {
    tenantId,
    ...(q.action ? { action: q.action } : {}),
    ...(q.entity ? { entity: q.entity } : {}),
    ...(q.userId ? { userId: q.userId } : {}),
    // Datas no fuso da clínica (-03:00).
    ...(q.from || q.to
      ? {
          createdAt: {
            ...(q.from ? { gte: new Date(`${q.from}T00:00:00-03:00`) } : {}),
            ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999-03:00`) } : {}),
          },
        }
      : {}),
  };
}

const auditInclude = { user: { select: { name: true, role: true } } } as const;

/** Trilha de auditoria do tenant, com filtros e paginação (RF-024). */
export async function listAuditLogs(tenantId: string, q: AuditQuery) {
  const where = auditWhere(tenantId, q);
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      include: auditInclude,
      orderBy: { createdAt: 'desc' },
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, page: q.page, pageSize: q.pageSize, total };
}

/** Aspas em tudo; apóstrofo antes de = + - @ para a planilha não executar fórmula. */
export function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value);
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
}

/** Mesmos filtros da tela, até 5.000 linhas. */
export async function exportAuditCsv(tenantId: string, q: AuditQuery): Promise<string> {
  const rows = await prisma.auditLog.findMany({
    where: auditWhere(tenantId, q),
    include: auditInclude,
    orderBy: { createdAt: 'desc' },
    take: 5000,
  });
  const lines = rows.map((r) =>
    [r.createdAt.toISOString(), r.user?.name, r.user?.role, r.action, r.entity, r.entityId].map(csvCell).join(';')
  );
  return ['data;usuario;papel;acao;entidade;registro', ...lines].join('\r\n');
}

export function recordAuditLog(input: {
  tenantId: string;
  userId?: string;
  action: string;
  entity: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  return prisma.auditLog.create({
    data: {
      tenantId: input.tenantId,
      userId: input.userId,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId,
      metadata: input.metadata as object | undefined,
    },
  });
}

import { randomBytes } from 'node:crypto';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { hashPassword } from '../../shared/utils/password';
import { todayLocal } from '../../shared/utils/datetime';
import { appUrl, sendMail } from '../../shared/email/mailer';
import { generateRefreshToken, hashToken } from '../auth/session';
import { recordAuditLog } from '../audit/service';
import { consentRows } from '../account/terms';
import type { AgendaQuery, RegisterClinicInput } from './schemas';

export const INVITE_TTL_DAYS = 7;
const DAY_MS = 86_400_000;

/** "Clínica São José" → "clinica-sao-jose-3f9a1c" (o sufixo evita repetição). */
export function clinicSlug(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'clinica'}-${randomBytes(3).toString('hex')}`;
}

function emailTaken(): AppError {
  return new AppError(409, 'E-mail já cadastrado.', { code: ErrorCodes.EMAIL_JA_CADASTRADO });
}

/** Cria a clínica (tenant isolado) já com a conta administradora (RF-023). */
export async function registerClinic(input: RegisterClinicInput, ip?: string) {
  if (await prisma.user.findFirst({ where: { email: input.email }, select: { id: true } })) throw emailTaken();
  const passwordHash = await hashPassword(input.password);
  const { tenant, admin } = await prisma.$transaction(async (tx) => {
    const tenant = await tx.tenant.create({ data: { name: input.clinicName, slug: clinicSlug(input.clinicName) } });
    const admin = await tx.user.create({
      data: {
        tenantId: tenant.id,
        name: input.name,
        email: input.email,
        passwordHash,
        role: 'ADMIN',
        consents: { create: consentRows(tenant.id, ip) },
      },
      select: { id: true, name: true, email: true, role: true, tenantId: true },
    });
    return { tenant, admin };
  });
  await recordAuditLog({
    tenantId: tenant.id,
    userId: admin.id,
    action: 'TENANT_CRIADO',
    entity: 'Tenant',
    entityId: tenant.id,
  });
  return admin;
}

/** Visão da clínica: profissionais e convites. Sem dado clínico. */
export async function getClinic(tenantId: string, now = new Date()) {
  const [tenant, professionals, invites] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true, name: true } }),
    prisma.psychologistProfile.findMany({
      where: { tenantId, user: { deletedAt: null } },
      select: {
        id: true,
        crp: true,
        specialty: true,
        active: true,
        user: { select: { name: true, email: true } },
        _count: {
          select: {
            appointments: { where: { status: { in: ['PENDENTE', 'CONFIRMADA'] }, scheduledAt: { gt: now } } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.tenantInvite.findMany({
      where: { tenantId, acceptedAt: null },
      select: { id: true, email: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    }),
  ]);
  if (!tenant) throw new AppError(404, 'Clínica não encontrada.');
  return {
    ...tenant,
    professionals: professionals.map(({ _count, ...p }) => ({ ...p, upcomingAppointments: _count.appointments })),
    invites: invites.map((i) => ({ ...i, expired: i.expiresAt <= now })),
  };
}

/** Convite válido por sete dias. O link também volta na resposta para o administrador repassar. */
export async function invitePsychologist(tenantId: string, userId: string, email: string, now = new Date()) {
  if (await prisma.user.findFirst({ where: { email }, select: { id: true } })) throw emailTaken();
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { name: true } });
  const token = generateRefreshToken();
  // Reenviar substitui o convite anterior para o mesmo e-mail.
  await prisma.tenantInvite.deleteMany({ where: { tenantId, email, acceptedAt: null } });
  const invite = await prisma.tenantInvite.create({
    data: {
      tenantId,
      invitedById: userId,
      email,
      tokenHash: hashToken(token),
      expiresAt: new Date(now.getTime() + INVITE_TTL_DAYS * DAY_MS),
    },
    select: { id: true, email: true, expiresAt: true },
  });
  const link = `${appUrl()}/register#convite=${token}`;
  const emailSent = await sendMail({
    to: email,
    subject: `Convite para atender na ${tenant?.name ?? 'clínica'} pelo PsiApp`,
    text: `Você foi convidado(a) para atender na ${tenant?.name ?? 'clínica'}.\n\nCrie sua conta em até ${INVITE_TTL_DAYS} dias:\n${link}`,
  });
  await recordAuditLog({
    tenantId,
    userId,
    action: 'CONVITE_ENVIADO',
    entity: 'TenantInvite',
    entityId: invite.id,
  });
  return { ...invite, link, emailSent };
}

export async function revokeInvite(tenantId: string, userId: string, id: string): Promise<void> {
  const { count } = await prisma.tenantInvite.deleteMany({ where: { id, tenantId, acceptedAt: null } });
  if (count === 0) throw new AppError(404, 'Convite não encontrado.');
  await recordAuditLog({ tenantId, userId, action: 'CONVITE_CANCELADO', entity: 'TenantInvite', entityId: id });
}

/** Desativar exige agenda futura vazia; nada é apagado e o acesso ao histórico continua. */
export async function setProfessionalActive(
  tenantId: string,
  userId: string,
  id: string,
  active: boolean,
  now = new Date()
) {
  await prisma.$transaction(async (tx) => {
    // Primeiro bloqueia novos pedidos, depois conta: erro abaixo desfaz a transação.
    const { count } = await tx.psychologistProfile.updateMany({
      where: { id, tenantId, user: { deletedAt: null } },
      data: { active },
    });
    if (count === 0) throw new AppError(404, 'Profissional não encontrado.');
    if (active) return;
    const upcoming = await tx.appointment.count({
      where: {
        tenantId,
        psychologistId: id,
        status: { in: ['PENDENTE', 'CONFIRMADA'] },
        scheduledAt: { gt: now },
      },
    });
    if (upcoming > 0) {
      throw new AppError(409, 'O profissional tem consultas futuras. Remaneje ou cancele antes de desativar.', {
        code: ErrorCodes.PROFISSIONAL_COM_CONSULTAS,
        details: { upcoming },
      });
    }
  });
  await recordAuditLog({
    tenantId,
    userId,
    action: active ? 'PROFISSIONAL_REATIVADO' : 'PROFISSIONAL_DESATIVADO',
    entity: 'PsychologistProfile',
    entityId: id,
  });
  return { id, active };
}

/** Agenda consolidada: quem, quando e situação. Observações e motivos ficam de fora. */
export function clinicAgenda(tenantId: string, q: AgendaQuery, now = new Date()) {
  const ymd = q.from ?? todayLocal(now).toISOString().slice(0, 10);
  const start = new Date(`${ymd}T00:00:00-03:00`);
  return prisma.appointment.findMany({
    where: { tenantId, scheduledAt: { gte: start, lt: new Date(start.getTime() + q.days * DAY_MS) } },
    select: {
      id: true,
      scheduledAt: true,
      status: true,
      availability: { select: { modality: true } },
      psychologist: { select: { user: { select: { name: true } } } },
      patient: { select: { user: { select: { name: true } } } },
    },
    orderBy: { scheduledAt: 'asc' },
    take: 500,
  });
}

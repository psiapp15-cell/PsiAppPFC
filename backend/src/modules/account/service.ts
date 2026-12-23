import { randomUUID } from 'node:crypto';
import { prisma } from '../../shared/prisma/prismaClient';
import { AppError, ErrorCodes } from '../../shared/errors/AppError';
import { requirePatientProfileId, requirePsychologistProfileId } from '../../shared/auth/profiles';
import { hashPassword } from '../../shared/utils/password';
import { appUrl, sendMail } from '../../shared/email/mailer';
import { confirmPassword } from '../auth/service';
import { auditSecurityEvent, generateRefreshToken, hashToken } from '../auth/session';
import { recordAuditLog } from '../audit/service';
import { createNotification } from '../notifications/service';
import { consentRows, pendingDocuments } from './terms';
import type { UpdateAccountInput } from './schemas';

export const RESET_TTL_MINUTES = 30;
/** Prazo para o psicólogo atender o pedido de acesso ao prontuário (RF-022). */
export const RECORD_REQUEST_DAYS = 15;
const DAY_MS = 86_400_000;

/* ---------------- Recuperação de senha (RF-016) ---------------- */

/**
 * Gera o link e envia por e-mail. O controller não espera esta função e responde
 * sempre a mesma coisa, então nem o texto nem o tempo revelam se a conta existe.
 */
export async function requestPasswordReset(email: string, now = new Date()): Promise<void> {
  const users = await prisma.user.findMany({
    where: { email, deletedAt: null },
    select: { id: true, tenantId: true, name: true },
  });
  for (const user of users) {
    const token = generateRefreshToken();
    // Um pedido novo invalida os links anteriores ainda não usados.
    await prisma.passwordReset.deleteMany({ where: { userId: user.id, usedAt: null } });
    await prisma.passwordReset.create({
      data: {
        tenantId: user.tenantId,
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + RESET_TTL_MINUTES * 60_000),
      },
    });
    // O token vai no fragmento (#): o navegador não o envia ao servidor nem em Referer.
    await sendMail({
      to: email,
      subject: 'Redefinição de senha do PsiApp',
      text: `Olá, ${user.name}.\n\nPara criar uma nova senha, abra o link abaixo em até ${RESET_TTL_MINUTES} minutos:\n${appUrl()}/reset-password#${token}\n\nSe você não pediu a troca, ignore esta mensagem.`,
    });
    await auditSecurityEvent({
      tenantId: user.tenantId,
      userId: user.id,
      action: 'SENHA_RECUPERACAO_PEDIDA',
      entity: 'User',
      entityId: user.id,
    });
  }
}

/** Uso único: a condição usedAt = null decide quem vence em pedidos simultâneos. */
export async function resetPassword(token: string, newPassword: string, now = new Date()) {
  const row = await prisma.passwordReset.findUnique({ where: { tokenHash: hashToken(token) } });
  const invalid = () =>
    new AppError(400, 'Link inválido ou expirado. Peça um novo.', { code: ErrorCodes.LINK_INVALIDO });
  if (!row || row.usedAt || row.expiresAt <= now) throw invalid();

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    const { count } = await tx.passwordReset.updateMany({
      where: { id: row.id, usedAt: null },
      data: { usedAt: now },
    });
    if (count !== 1) throw invalid();
    await tx.user.update({
      where: { id: row.userId },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    });
    await tx.session.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'LOGOUT' },
    });
  });
  await auditSecurityEvent({
    tenantId: row.tenantId,
    userId: row.userId,
    action: 'SENHA_REDEFINIDA',
    entity: 'User',
    entityId: row.userId,
  });
}

/* ---------------- Minha conta (RF-009, RF-017, RF-021) ---------------- */

export async function getAccount(tenantId: string, userId: string) {
  const user = await prisma.user.findFirst({
    where: { id: userId, tenantId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      emailReminders: true,
      patientProfile: { select: { phone: true, birthDate: true } },
      psychologistProfile: {
        select: {
          crp: true,
          specialty: true,
          approach: true,
          bio: true,
          sessionPriceCents: true,
          city: true,
          state: true,
          ageRange: true,
          careNotes: true,
        },
      },
      consents: { select: { document: true, version: true, acceptedAt: true } },
    },
  });
  if (!user) throw new AppError(404, 'Usuário não encontrado.');
  return { ...user, pendingDocuments: pendingDocuments(user.consents) };
}

export async function updateAccount(tenantId: string, userId: string, role: string, input: UpdateAccountInput) {
  const { name, emailReminders, phone, ...professional } = input;
  const allowed = role === 'PATIENT' ? ['phone'] : role === 'PSYCHOLOGIST' ? Object.keys(professional) : [];
  const wrong = Object.keys({ ...(phone !== undefined ? { phone } : {}), ...professional }).filter(
    (k) => !allowed.includes(k)
  );
  if (wrong.length > 0) {
    throw new AppError(400, `Campo não disponível para este perfil: ${wrong.join(', ')}.`, {
      code: ErrorCodes.VALIDACAO,
    });
  }
  await prisma.user.update({
    where: { id: userId },
    data: {
      name,
      emailReminders,
      ...(phone !== undefined ? { patientProfile: { update: { phone } } } : {}),
      ...(Object.keys(professional).length > 0 ? { psychologistProfile: { update: professional } } : {}),
    },
    select: { id: true },
  });
  await recordAuditLog({
    tenantId,
    userId,
    action: 'CONTA_ALTERADA',
    entity: 'User',
    entityId: userId,
    // Só os nomes dos campos: os valores são dados pessoais.
    metadata: { fields: Object.keys(input) },
  });
  return getAccount(tenantId, userId);
}

export async function acceptTerms(tenantId: string, userId: string, ip?: string) {
  await prisma.consent.createMany({
    data: consentRows(tenantId, ip).map((c) => ({ ...c, userId })),
    skipDuplicates: true,
  });
  return { pendingDocuments: [] as string[] };
}

/* ---------------- Exclusão da conta (RF-022, RNE-021) ---------------- */

/**
 * Exclusão lógica com anonimização. Consultas e prontuários continuam guardados
 * (Resolução CFP 001/2009). O nome só permanece quando há prontuário, porque o
 * documento sob guarda precisa identificar o paciente (ou o autor, no psicólogo).
 */
export async function deleteAccount(
  tenantId: string,
  userId: string,
  role: string,
  password: string,
  now = new Date()
): Promise<void> {
  if (role === 'ADMIN') {
    throw new AppError(403, 'A conta administradora da clínica não pode ser excluída por aqui.');
  }
  await confirmPassword(tenantId, userId, password, now);

  const mine = role === 'PATIENT' ? { patient: { userId } } : { psychologist: { userId } };
  await prisma.$transaction(async (tx) => {
    const upcoming = await tx.appointment.count({
      where: { tenantId, ...mine, status: { in: ['PENDENTE', 'CONFIRMADA'] }, scheduledAt: { gt: now } },
    });
    if (upcoming > 0) {
      throw new AppError(409, 'Cancele suas consultas futuras antes de excluir a conta.', {
        code: ErrorCodes.CONTA_COM_CONSULTAS,
        details: { upcoming },
      });
    }
    const records = await tx.medicalRecord.count({ where: { tenantId, ...mine } });
    await tx.user.update({
      where: { id: userId },
      data: {
        ...(records === 0 ? { name: 'Conta excluída' } : {}),
        email: `excluida-${userId}@psiapp.invalid`,
        // Texto que não é hash bcrypt: nenhuma senha confere.
        passwordHash: `excluida:${randomUUID()}`,
        emailReminders: false,
        deletedAt: now,
      },
    });
    if (role === 'PATIENT') {
      await tx.patientProfile.updateMany({ where: { tenantId, userId }, data: { phone: null, birthDate: null } });
    } else {
      await tx.psychologistProfile.updateMany({
        where: { tenantId, userId },
        data: { active: false, bio: null, city: null, state: null, sessionPriceCents: null, careNotes: null },
      });
      await tx.availability.deleteMany({ where: { tenantId, psychologist: { userId }, isBooked: false } });
    }
    await tx.therapeuticBond.updateMany({
      where: { tenantId, ...mine, status: { not: 'ENDED' } },
      data: { status: 'ENDED', endedAt: now },
    });
    await tx.notification.deleteMany({ where: { tenantId, userId } });
    await tx.passwordReset.deleteMany({ where: { userId } });
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: now, revokedReason: 'LOGOUT' },
    });
  });
  await recordAuditLog({ tenantId, userId, action: 'CONTA_EXCLUIDA', entity: 'User', entityId: userId });
}

/* ---------------- Pedido de acesso ao prontuário (RF-022) ---------------- */

const requestSelect = {
  id: true,
  createdAt: true,
  answeredAt: true,
  patientId: true,
  patient: { select: { user: { select: { name: true } } } },
  psychologistId: true,
  psychologist: { select: { user: { select: { name: true } } } },
} as const;

const withDueDate = <T extends { createdAt: Date }>(r: T) => ({
  ...r,
  dueAt: new Date(r.createdAt.getTime() + RECORD_REQUEST_DAYS * DAY_MS),
});

export async function requestRecordAccess(tenantId: string, userId: string, psychologistId: string) {
  const patientId = await requirePatientProfileId(tenantId, userId);
  const bond = await prisma.therapeuticBond.findFirst({
    where: { tenantId, patientId, psychologistId, status: { not: 'PENDING' } },
    select: { psychologist: { select: { userId: true } } },
  });
  if (!bond) {
    throw new AppError(404, 'Você não tem acompanhamento com este profissional.', {
      code: ErrorCodes.VINCULO_INEXISTENTE,
    });
  }
  const open = await prisma.recordAccessRequest.findFirst({
    where: { tenantId, patientId, psychologistId, answeredAt: null },
    select: { id: true },
  });
  if (open) {
    throw new AppError(409, 'Já existe um pedido em andamento para este profissional.', {
      code: ErrorCodes.PEDIDO_EM_ANDAMENTO,
    });
  }
  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.recordAccessRequest.create({
      data: { tenantId, patientId, psychologistId },
      select: requestSelect,
    });
    await createNotification(tx, {
      tenantId,
      userId: bond.psychologist.userId,
      type: 'RECORD_ACCESS_REQUEST',
      title: 'Pedido de acesso ao prontuário',
      message: `${row.patient.user.name} pediu acesso ao próprio prontuário. Prazo: ${RECORD_REQUEST_DAYS} dias.`,
    });
    return row;
  });
  await recordAuditLog({
    tenantId,
    userId,
    action: 'PRONTUARIO_ACESSO_SOLICITADO',
    entity: 'RecordAccessRequest',
    entityId: created.id,
  });
  return withDueDate(created);
}

/** Paciente vê os que fez; psicólogo, os que recebeu. */
export async function listRecordRequests(tenantId: string, userId: string, role: string) {
  const mine = role === 'PATIENT' ? { patient: { userId } } : { psychologist: { userId } };
  const rows = await prisma.recordAccessRequest.findMany({
    where: { tenantId, ...mine },
    select: requestSelect,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return rows.map(withDueDate);
}

export async function answerRecordRequest(tenantId: string, userId: string, id: string, now = new Date()) {
  const psychologistId = await requirePsychologistProfileId(tenantId, userId);
  const { count } = await prisma.recordAccessRequest.updateMany({
    where: { id, tenantId, psychologistId, answeredAt: null },
    data: { answeredAt: now },
  });
  if (count === 0) throw new AppError(404, 'Pedido não encontrado ou já atendido.');
  await recordAuditLog({
    tenantId,
    userId,
    action: 'PRONTUARIO_ACESSO_ATENDIDO',
    entity: 'RecordAccessRequest',
    entityId: id,
  });
  return { id, answeredAt: now };
}

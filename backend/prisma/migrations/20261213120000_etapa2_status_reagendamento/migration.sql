-- Retomada, etapa 2 (13/12/2026): ciclo completo da consulta e notificações.
--
-- 1. Status que faltavam (doc 17.5): EXPIRADA (RNE-014), REAGENDADA (RNE-016)
--    e NAO_COMPARECEU (RNE-018).
-- 2. Tipos de notificação: expiração, reagendamento e nova mensagem (RF-013).
-- 3. Reagendamento: a nova solicitação referencia a consulta original
--    (doc: consulta_origem_id) e só pode existir UM pedido pendente por consulta.
--
-- Atenção: o Prisma 5 não representa índices parciais no schema. Ao gerar uma
-- nova migration com `prisma migrate dev --create-only`, confira se o SQL gerado
-- não contém DROP INDEX de "Appointment_active_*" ou "Appointment_pending_reschedule_key"
-- e remova essas linhas.

-- AlterEnum
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'EXPIRADA';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'REAGENDADA';
ALTER TYPE "AppointmentStatus" ADD VALUE IF NOT EXISTS 'NAO_COMPARECEU';

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'APPOINTMENT_EXPIRED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'APPOINTMENT_RESCHEDULED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'NEW_MESSAGE';

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN "originAppointmentId" TEXT;

-- CreateIndex
CREATE INDEX "Appointment_originAppointmentId_idx" ON "Appointment"("originAppointmentId");

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_originAppointmentId_fkey"
  FOREIGN KEY ("originAppointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Um único pedido de reagendamento PENDENTE por consulta original (RNE-016).
CREATE UNIQUE INDEX "Appointment_pending_reschedule_key"
  ON "Appointment"("originAppointmentId")
  WHERE "status" = 'PENDENTE' AND "originAppointmentId" IS NOT NULL;

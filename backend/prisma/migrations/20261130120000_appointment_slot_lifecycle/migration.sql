-- Retomada, etapa 1 (30/11/2026): ciclo de reserva de horário.
--
-- Antes: "Appointment"."availabilityId" era único. Depois de uma recusa ou de um
-- cancelamento o horário nunca mais podia ser solicitado, e uma segunda
-- solicitação para o mesmo horário quebrava com erro 500.
-- Agora: o horário guarda o histórico de consultas, mas só pode ter UMA consulta
-- ativa (PENDENTE ou CONFIRMADA), garantido por índice único parcial (RNE-003).
--
-- Atenção: o Prisma 5 não representa índices parciais no schema. Ao gerar uma
-- nova migration com `prisma migrate dev --create-only`, confira se o SQL gerado
-- não contém DROP INDEX de "Appointment_active_*" e remova essas linhas.

-- 1. Campos do ciclo de vida da consulta (doc 18.3: respondida_em, motivo_status, cancelamento_tardio).
ALTER TABLE "Appointment"
  ADD COLUMN "respondedAt" TIMESTAMP(3),
  ADD COLUMN "statusReason" TEXT,
  ADD COLUMN "lateCancellation" BOOLEAN NOT NULL DEFAULT false;

-- 2. "scheduledAt" passa a guardar o início real (data + hora local America/Sao_Paulo), em UTC.
--    Antes guardava só a data (meia-noite), o que também impediria o índice do passo 4.
UPDATE "Appointment" AS ap
SET "scheduledAt" = ((av."date"::date + av."time"::time) AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'UTC'
FROM "Availability" AS av
WHERE ap."availabilityId" = av."id";

-- 3. Um horário pode ter várias consultas no histórico...
DROP INDEX "Appointment_availabilityId_key";
CREATE INDEX "Appointment_availabilityId_idx" ON "Appointment"("availabilityId");

-- 4. ...mas no máximo uma ativa, e o psicólogo não pode ter duas consultas ativas no mesmo início (RNF-005).
CREATE UNIQUE INDEX "Appointment_active_availability_key"
  ON "Appointment"("availabilityId")
  WHERE "status" IN ('PENDENTE', 'CONFIRMADA') AND "availabilityId" IS NOT NULL;

CREATE UNIQUE INDEX "Appointment_active_psychologist_start_key"
  ON "Appointment"("psychologistId", "scheduledAt")
  WHERE "status" IN ('PENDENTE', 'CONFIRMADA');

-- 5. "isBooked" passa a significar "reservado por consulta ativa".
--    Corrige horários que ficaram presos depois de cancelamentos.
UPDATE "Availability" AS av
SET "isBooked" = EXISTS (
  SELECT 1 FROM "Appointment" AS ap
  WHERE ap."availabilityId" = av."id" AND ap."status" IN ('PENDENTE', 'CONFIRMADA')
);

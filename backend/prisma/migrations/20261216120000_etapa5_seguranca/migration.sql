-- Etapa 5 (16/12/2026): auditoria de segurança.
--
-- Proteções no próprio banco, que valem mesmo para quem acessa por fora da API
-- (script, console do Neon, bug futuro no código):
--
-- 1. AuditLog só aceita INSERT. UPDATE e DELETE são recusados. Única exceção: o
--    ON DELETE SET NULL de "userId" quando um usuário é removido (o registro do
--    evento continua, sem o vínculo com a conta apagada).
-- 2. MedicalRecord é imutável: UPDATE e DELETE recusados (correção = adendo).
--    O prontuário tem guarda mínima de 5 anos (Resolução CFP 001/2009).
--
-- Para corrigir algo de verdade (ordem judicial, por exemplo), um DBA precisa
-- desligar o trigger de forma explícita e registrada:
--   ALTER TABLE "MedicalRecord" DISABLE TRIGGER medical_record_immutable;

CREATE OR REPLACE FUNCTION psiapp_audit_log_append_only() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE'
     AND OLD."userId" IS NOT NULL
     AND NEW."userId" IS NULL
     AND NEW."id" = OLD."id"
     AND NEW."tenantId" = OLD."tenantId"
     AND NEW."action" = OLD."action"
     AND NEW."entity" = OLD."entity"
     AND NEW."entityId" IS NOT DISTINCT FROM OLD."entityId"
     AND NEW."metadata"::text IS NOT DISTINCT FROM OLD."metadata"::text
     AND NEW."createdAt" = OLD."createdAt" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'AuditLog é somente inserção (% recusado)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION psiapp_audit_log_append_only();

CREATE OR REPLACE FUNCTION psiapp_medical_record_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Registro de prontuário é imutável (% recusado); use um adendo', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER medical_record_immutable
  BEFORE UPDATE OR DELETE ON "MedicalRecord"
  FOR EACH ROW EXECUTE FUNCTION psiapp_medical_record_immutable();

-- Auditoria por usuário (consulta de eventos de login e acesso a prontuário).
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

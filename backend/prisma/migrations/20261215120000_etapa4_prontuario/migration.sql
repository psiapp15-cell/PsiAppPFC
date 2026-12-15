-- Etapa 4 (15/12/2026): prontuário.
--
-- Registros são imutáveis (sem UPDATE/DELETE na API). Correção = adendo que
-- aponta para o registro original. O conteúdo é gravado cifrado (AES-256-GCM)
-- pela aplicação; o banco nunca vê o texto clínico.

-- AlterTable
ALTER TABLE "MedicalRecord" ADD COLUMN "addendumOfId" TEXT;

-- CreateIndex
CREATE INDEX "MedicalRecord_addendumOfId_idx" ON "MedicalRecord"("addendumOfId");

-- AddForeignKey
ALTER TABLE "MedicalRecord" ADD CONSTRAINT "MedicalRecord_addendumOfId_fkey" FOREIGN KEY ("addendumOfId") REFERENCES "MedicalRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

#!/usr/bin/env bash
# Build do Render (etapa 6): front + API num serviço só, no mesmo domínio.
#
# Ordem pensada para não deixar o banco à frente de um código que nem compilou:
#   1. instala e compila o front (VITE_API_URL=/api: API na mesma origem);
#   2. instala, gera o cliente Prisma e compila a API;
#   3. SÓ ENTÃO aplica migrations pendentes, se MIGRATE_ON_DEPLOY=true.
#
# `prisma migrate deploy` só aplica migrations ainda não aplicadas, na ordem, e
# nunca apaga dados nem recria o banco (diferente de `migrate dev`/`migrate reset`/
# `db push`, que NÃO devem ser usados em produção). Se uma migration falhar, o
# build falha e o Render mantém a versão anterior no ar.
set -euo pipefail

echo "==> Front: instalação e build"
cd frontend
npm ci --include=dev
VITE_USE_MOCKS=false VITE_API_URL=/api npm run build
cd ..

echo "==> API: instalação, Prisma e build"
cd backend
npm ci --include=dev
npx prisma generate
npm run build

if [ "${MIGRATE_ON_DEPLOY:-false}" = "true" ]; then
  echo "==> Banco: migrations pendentes (prisma migrate deploy)"
  npx prisma migrate deploy
else
  echo "==> Banco: MIGRATE_ON_DEPLOY diferente de true; migrations NÃO aplicadas."
  echo "    Rode 'npx prisma migrate deploy' manualmente antes de usar esta versão."
fi

# PsiApp

Plataforma web para conectar **pacientes** e **psicólogos**: busca de profissionais, solicitação de consultas, gestão de disponibilidade e acompanhamento de status — projeto de Engenharia de Software (7º período).

## Proposta do aplicativo

| Persona | O que faz no MVP |
|---------|------------------|
| **Paciente** | Busca psicólogos com filtros permitidos, vê perfil, solicita horário (PENDENTE), acompanha e cancela consultas |
| **Psicólogo** | Cadastra disponibilidade, aceita ou recusa solicitações, vê agenda, mensagens e notificações |

Regra central: toda consulta nasce **PENDENTE** até o psicólogo aceitar (**CONFIRMADA**) ou recusar (**RECUSADA**).

## Stack

| Camada | Tecnologias |
|--------|-------------|
| **Frontend** | React, TypeScript, Vite, Mantine UI, React Router, Zustand, TanStack Query |
| **Backend** | Node.js, NestJS, TypeScript, Prisma ORM, JWT, RBAC, Zod |
| **Banco** | PostgreSQL ([Neon](https://neon.tech)) |

**Arquitetura:** monólito modular stateless, multi-tenant (`tenantId`), API REST em `/api`.

Diagrama: [`docs/arquitetura.md`](docs/arquitetura.md) · decisões: [`docs/decisões.md`](docs/decisões.md).

## Status do projeto (retomada, etapa 3 em andamento, 13/12/2026)

| Área | Situação |
|------|----------|
| UI paciente + psicólogo | Completa; funciona em modo mock e com a API real |
| Modo **mock** (`VITE_USE_MOCKS=true`) | Demonstração sem rede |
| Modo **API real** | Cadastro, login com sessão segura (cookie httpOnly com rotação, logout no servidor, bloqueio após 5 tentativas), busca paginada com filtros no servidor, solicitação, aceite/recusa, cancelamento, reagendamento, desfecho, disponibilidade, notificações (sino) e mensagens |
| Backend NestJS + Prisma | JWT tipado, RBAC com verificação de dono, ciclo de consulta completo (8 status), formato único de erro |
| Neon | Configurado. **Aplicar a migration `20261213180000`** (`npx prisma migrate deploy`) |
| Prontuário | Psicólogo com vínculo lê e escreve; conteúdo cifrado (AES-256-GCM), registros imutáveis com adendos, acesso auditado. **Aplicar a migration `20261215120000`** e definir `MEDICAL_RECORD_KEY` em produção |
| Vínculo terapêutico | Criado no aceite da consulta; psicólogo encerra pela tela do prontuário |
| Segurança | Limite de requisições por IP (429), mais forte em login e cadastro |
| CI | GitHub Actions: testes e build do back e do front a cada push/PR |
| Auditoria de segurança (etapa 5) | Access token revogável na hora, troca de senha, exportação de dados (LGPD), auditoria imutável no banco, cabeçalhos e CSP. Relatório: [`docs/seguranca.md`](docs/seguranca.md). **Aplicar a migration `20261216120000`** |

Diagnóstico, divergências com a documentação v2.0 e plano por etapas: [`docs/retomada-diagnostico-e-plano.md`](docs/retomada-diagnostico-e-plano.md) · andamento: [`docs/proximos-passos.md`](docs/proximos-passos.md).

## Publicação (Render + Neon)

Site e API no mesmo domínio, num serviço do Render; banco no Neon. Passo a passo, variáveis de ambiente e contas de demonstração: [`docs/deploy.md`](docs/deploy.md).

## Como rodar (apresentação)

### 1. Demo rápida (mocks — sem banco)

```bash
cd frontend
npm install
npm run dev
```

Abra http://localhost:5173. Aparece o aviso "Modo demonstração". Use `camila.souza@email.com` (paciente) ou `ana.costa@email.com` (psicóloga); com outro e-mail, o seletor define o perfil.

### 2. Com API + Neon (integração real)

**Backend:**

```bash
cd backend
npm install
copy .env.example .env
# Preencha DATABASE_URL (pooler) e DIRECT_URL (host direto) — Neon Console
npm run prisma:generate
npx prisma migrate deploy  # aplica as migrations pendentes (inclui 20261213180000)
npm run prisma:seed        # horários sempre no futuro
npm run dev
```

**Frontend** — crie `frontend/.env.local`:

```env
VITE_USE_MOCKS=false
VITE_API_URL=http://localhost:3333/api
```

```bash
cd frontend
npm run dev
```

**Logins demo** (após seed, senha `123456`):

| Perfil | E-mail |
|--------|--------|
| Paciente | `camila.souza@email.com` |
| Psicóloga | `ana.costa@email.com` |
| Psicólogo | `bruno.lima@email.com` |

Rotas-chave para a banca: `/register` · `/patient/search` · `/patient/psychologist/:id` · `/patient/appointments` · `/patient/messages` · `/psychologist/requests` · `/psychologist/schedule` · `/psychologist/availability`.

### Testes automatizados

```bash
npm install          # raiz — dependências dos scripts de teste
npm run test:all     # 298 testes (103 front + 195 back), sem banco

cd backend && npm run test:neon   # 53 verificações HTTP com banco real (backend rodando; ~35 s)
```

## Variáveis de ambiente

Ver `frontend/.env.example` e `backend/.env.example`. **Nunca** commite `.env` com senhas.

## Documentação

| Documento | Conteúdo |
|-----------|----------|
| [`docs/apresentacao.md`](docs/apresentacao.md) | Roteiro da banca (10–15 min) |
| [`docs/guia.md`](docs/guia.md) | Prints em `docs/prints/` |
| [`docs/escopo-do-projeto.md`](docs/escopo-do-projeto.md) | Escopo e regras |
| [`docs/api_contratos.md`](docs/api_contratos.md) | Contratos REST |
| [`docs/entrega-sumário.md`](docs/entrega-sumário.md) | Resumo da entrega |
| [`docs/retomada-diagnostico-e-plano.md`](docs/retomada-diagnostico-e-plano.md) | Diagnóstico da retomada e plano por etapas |
| [`docs/proximos-passos.md`](docs/proximos-passos.md) | Andamento das etapas |
| [`docs/testes-de-automacao.md`](docs/testes-de-automacao.md) | Suíte automatizada |
| [`docs/etapa2-como-testar.md`](docs/etapa2-como-testar.md) | Passo a passo para validar a etapa 2 (Windows) |
| [`docs/etapa3-como-testar.md`](docs/etapa3-como-testar.md) | Passo a passo para validar a etapa 3 (sessão segura, Windows) |

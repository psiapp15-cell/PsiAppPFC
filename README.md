# PsiApp

Plataforma web para conectar **pacientes** e **psicólogos**: busca de profissionais, solicitação de consultas, gestão de disponibilidade e acompanhamento de status — projeto de Engenharia de Software (8º período).

## Proposta do aplicativo

| Persona | O que faz no MVP |
|---------|------------------|
| **Paciente** | Busca psicólogos com filtros permitidos, vê perfil, solicita horário (PENDENTE), acompanha e cancela consultas |
| **Psicólogo** | Cadastra disponibilidade, aceita ou recusa solicitações, registra desfecho e prontuário, acompanha indicadores |
| **Gestor da clínica** | Convida e desativa psicólogos, vê a agenda da equipe e a auditoria |

Regra central: toda consulta nasce **PENDENTE** até o psicólogo aceitar (**CONFIRMADA**) ou recusar (**RECUSADA**).

## Stack

| Camada | Tecnologias |
|--------|-------------|
| **Frontend** | React, TypeScript, Vite, Mantine UI, React Router, Zustand, TanStack Query |
| **Backend** | Node.js, NestJS, TypeScript, Prisma ORM, JWT, RBAC, Zod |
| **Banco** | PostgreSQL ([Neon](https://neon.tech)) |

**Arquitetura:** monólito modular stateless, multi-tenant (`tenantId`), API REST em `/api`.

Diagrama: [`docs/arquitetura.md`](docs/arquitetura.md) · decisões: [`docs/decisões.md`](docs/decisões.md).

## Situação (22/12/2026)

Site publicado: https://psiapp-j5zb.onrender.com/ (a primeira visita pode demorar cerca de um minuto).

| Área | Situação |
|------|----------|
| Requisitos funcionais | 25 de 25 implementados no código. Os itens da revisão pós-banca entram no site publicado no próximo deploy, que é manual |
| Paciente | Busca, solicitação, cancelamento, reagendamento, histórico, mensagens, notificações, "Minha conta", pedido de prontuário e exclusão da conta |
| Psicólogo | Disponibilidade, solicitações, agenda, desfecho, prontuário cifrado, vínculo, painel com indicadores e histórico |
| Clínica | Cadastro, convites, equipe, agenda consolidada e auditoria com CSV (sem acesso a prontuários) |
| Conta | Recuperação de senha, aceite dos termos e lembretes. E-mails dependem de `RESEND_API_KEY` |
| Pendências | Sessões de usabilidade com usuários, login acima de ~5 req/s por instância, disponibilidade não medida, restauração do banco não ensaiada |

A migration `20261222120000_requisitos_finais` precisa estar aplicada (`npx prisma migrate deploy`; o build do Render faz isso).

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
npx prisma migrate deploy  # aplica as migrations pendentes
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

Rotas-chave para a banca: `/register` · `/patient/search` · `/patient/psychologist/:id` · `/patient/appointments` · `/patient/messages` · `/psychologist/requests` · `/psychologist/schedule` · `/psychologist/availability` · `/clinic/team`.

### Testes automatizados

```bash
npm install          # raiz — dependências dos scripts de teste
npm run test:all     # 478 testes (155 front + 323 back), sem banco

cd backend && npm run test:neon    # 79 verificações HTTP com banco real (API rodando)
npm run test:e2e                   # Playwright: jornadas e acessibilidade (API e site rodando)
cd backend && npm run test:carga   # carga e concorrência; só em banco descartável
```

O CI (`.github/workflows/ci.yml`) roda backend, frontend e o conjunto integração + navegador em cada pull request.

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

# PsiApp — Arquitetura

Visão do sistema na fase atual do projeto (acadêmica + Neon configurado).

## Fluxo geral

```
Paciente / Psicólogo
        │ usa (HTTPS)
        ▼
┌───────────────────────────────────────┐
│  Frontend Web (SPA)                    │
│  React · TypeScript · Vite             │
│  Mantine · TanStack Query · Zustand    │
│  execução: localhost / build estático  │
└─────────────────┬─────────────────────┘
                  │ HTTPS / JSON
                  ▼
┌───────────────────────────────────────┐
│  Backend API                           │
│  NestJS · TypeScript                   │
│  Monólito modular · stateless          │
│  JWT + RBAC · tenant_id                │
│  execução: localhost:3333              │
└─────────────────┬─────────────────────┘
                  │ Prisma
                  ▼
┌───────────────────────────────────────┐
│  PostgreSQL (Neon — sa-east-1)         │
└───────────────────────────────────────┘
```

## Camadas

| Camada | Tecnologia | Responsabilidade |
|--------|------------|------------------|
| Cliente | React SPA | UI paciente/psicólogo, estado (Zustand), cache (TanStack Query) |
| API | NestJS | REST `/api`, Zod, guards JWT e `@Roles` |
| Dados | Prisma + PostgreSQL | Persistência multi-tenant |

## Backend (NestJS)

- Módulos: `auth`, `users`, `psychologists`, `scheduling`, `appointments`, `messages`, `notifications`, `therapeutic-bonds`, `audit`, `tenants`, …
- `GET /health` fora do prefixo `/api`
- Neon: `DATABASE_URL` (pooler) + `DIRECT_URL` (migrations)

## Frontend

| Modo | Variável | Uso |
|------|----------|-----|
| Mock | `VITE_USE_MOCKS=true` | Apresentação offline, dados em memória |
| API | `VITE_USE_MOCKS=false` | Todas as telas na API real; respostas convertidas pelos mappers de `src/services/mappers/` |

## Segurança

- Senhas: bcrypt
- Sessão: JWT access (15 min) + refresh (7 dias, stateless); o `apiClient` renova sozinho ao receber 401 (cookie httpOnly previsto na etapa 3)
- RBAC: `PATIENT`, `PSYCHOLOGIST`, `ADMIN`
- Prontuário: API retorna **501** até requisitos clínicos/auditoria

## Integração (ponto de parada documentado)

| Fluxo | Estado |
|-------|--------|
| Cadastro, login + JWT com renovação automática | OK (etapa 2) |
| Busca `/patient/search` (filtros no servidor, paginada) | OK (etapa 2) |
| Perfil psicólogo e solicitação | OK |
| Consultas: aceitar, recusar, cancelar, reagendar, desfecho, expiração | OK (etapa 2) |
| Disponibilidade, notificações (sino) e mensagens | OK (etapa 2) |
| Prontuário | Bloqueado |

Evolução: [`proximos-passos.md`](proximos-passos.md).

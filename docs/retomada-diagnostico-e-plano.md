# PsiApp: Retomada do projeto (diagnóstico e plano de continuidade)

Data da análise: 30/11/2026
Base analisada:

- **Código:** `PsiAppPFC.zip` (todos os arquivos com data de 01/06/2026, fim do 7º período).
- **Documentação:** `PsiApp-Doc-Final.pdf` (versão 2.0, 22/11/2026, 111 páginas).
- **Documentos internos do repositório:** `docs/*.md`, `docs/RELATORIO_TESTES.txt`, `frontend/docs/PROGRESS_LOG.md`.

Regra usada na análise: o código é a referência do que existe; a documentação é a referência do que foi planejado.

---

## 1. Contexto reconstruído

| Item | Resumo |
|------|--------|
| Propósito | Plataforma web SaaS (HealthTech) que une captação (paciente encontra psicólogo) e gestão (agenda, solicitações, vínculo, prontuário). |
| Problemas atacados | Busca fragmentada de profissionais, agenda manual do psicólogo, estigma e falta de privacidade, falta de continuidade entre sessões. |
| Atores | Visitante, Paciente, Psicólogo, Administrador de clínica, Sistema (rotinas agendadas). |
| Regra central | Toda consulta nasce PENDENTE; o psicólogo aceita (CONFIRMADA) ou recusa (RECUSADA); um horário nunca vai para dois pacientes. |
| Arquitetura | Client-Server, monólito modular multi-tenant e stateless; API REST em `/api`. |
| Frontend | React 18, TypeScript, Vite 6, Mantine 7, TanStack Query 5, Zustand 5, React Router 6. |
| Backend | NestJS 10, Prisma 5.22, PostgreSQL (Neon), JWT (`jsonwebtoken`), RBAC por guards próprios, validação com Zod. |
| Testes | Vitest (front e back), Supertest; Playwright só instalado na raiz para capturar prints. |

Fluxo de dados atual: página React → hook TanStack Query → service (`USE_MOCKS` decide entre mock em memória e `apiRequest`) → controller Nest → service de domínio → cliente Prisma global (`shared/prisma/prismaClient.ts`) → PostgreSQL.

---

## 2. Divergência central: documentação × código

A documentação v2.0 afirma que a versão 1.0.0 está **concluída e em produção**: RF-001 a RF-025 implementados, CI/CD, E2E em três navegadores, k6, cobertura de 80%, Swagger, criptografia do prontuário, deploy na Vercel e no Render.

O código enviado corresponde ao **MVP do 7º período**: UI completa em modo mock, backend com rotas básicas, prontuário retornando 501 e boa parte das regras de negócio ausentes. Os próprios documentos internos (`proximos-passos.md`, `arquitetura.md`, `entrega-sumário.md`) confirmam esse estágio.

Consequência prática: a documentação v2.0 funciona como **especificação alvo**. Antes de qualquer apresentação, a equipe precisa decidir entre ajustar o texto de status da documentação ou alcançar o que ela descreve no código.

Evidências objetivas da divergência:

- Não existem `.github/workflows/`, `e2e/`, `load/`, configuração de ESLint, Prettier ou Husky.
- Não existem `@nestjs/swagger`, `@nestjs/schedule`, `@nestjs/throttler`, `nestjs-pino`, Resend, Axios, `@mantine/form`, `@mantine/dates`.
- O schema Prisma tem 10 modelos; o dicionário de dados da documentação descreve 16 entidades.
- `decisões.md` registra que a Vercel foi descartada; a documentação v2.0 diz que o front roda na Vercel.

---

## 3. Diagnóstico por requisito funcional

Legenda: **C** concluído · **P** parcialmente concluído · **N** pendente (não iniciado).

| RF | Tema | Status real | Situação no código |
|----|------|:-----------:|--------------------|
| 001 | Cadastro de paciente | P | `POST /auth/register` cria só o `User` (sem `PatientProfile`, telefone, nascimento, consentimento). Tela de cadastro do front é simulada mesmo com API. |
| 002 | Login | P | Login, access e refresh funcionam. Refresh vai no corpo (doc pede cookie httpOnly), não há rotação persistida, logout no servidor nem bloqueio por tentativas (RNE-023). Front não guarda o refresh nem renova o token. |
| 003 | Cadastro de psicólogo | P | Perfil profissional não é criado no cadastro; schema só tem `crp`, `specialty`, `approach`, `bio`. |
| 004 | Disponibilidade | P | Back: horários pontuais (data + hora), criar e remover. Doc pede blocos semanais, bloqueios e cálculo de horários livres. Front: `availabilityService` só tem mock. |
| 005 | Agendamento | P | Cria PENDENTE, mas `patientId` vem do corpo, horário não é reservado e o front envia corpo sem `patientId` (400 garantido em modo API). |
| 006 | Busca | P | Back ignora filtros; front filtra no cliente; mapper preenche preço, nota e local com valores fixos. Sem paginação e ordenação. |
| 007 | Cancelar e reagendar | P | Cancelar existe sem verificação de dono e sem liberar o horário. Reagendar não existe. |
| 008 | Histórico | N | Só `GET /appointments/me` sem filtros nem paginação. |
| 009 | Preferências do psicólogo | N | Sem campos nem endpoint. |
| 010 | Filtros restritos | P | Front exibe só filtros permitidos (com teste). Back não valida a query (lista de permissões e 400 ausentes). |
| 011 | Mensagens | P | Enviar e listar recebidas. Sem conversas, sem RNE-020 (qualquer usuário escreve para qualquer outro), sem aviso CVV/SAMU. Front usa mock. |
| 012 | Aceitar e recusar | P | Muda o status, mas qualquer psicólogo do tenant decide consultas de outro, sem revalidar conflito, sem vínculo e sem notificação. |
| 013 | Notificações | P | Listar e marcar todas como lidas. Nenhuma notificação é gerada no back. Sem e-mail. |
| 014 | Agenda visual | P | Telas no front com dados mock. |
| 015 | Prontuário | N | API retorna 501 de propósito; front mostra tela bloqueada. |
| 016 | Recuperação de senha | N | Inexistente. |
| 017 | Minha conta | N | Inexistente. |
| 018 | Dashboard do psicólogo | P | Tela com dados fictícios; sem endpoint de indicadores. |
| 019 | Desfecho da consulta | N | Enum tem REALIZADA, faltam NAO_COMPARECEU e os endpoints. |
| 020 | Vínculo terapêutico | P | Tabela e listagem existem; o vínculo nunca é criado nem encerrado. |
| 021 | Aceite de termos | N | Inexistente. |
| 022 | Direitos LGPD | N | Inexistente. |
| 023 | Clínicas | N | `POST /tenants` é público e sem convite. |
| 024 | Auditoria | P | Tabela e `GET /audit` (admin); nada grava log. |
| 025 | Rotinas automáticas | N | Sem `@nestjs/schedule`. |

**Concluído de fato:** landing, layout responsivo, rotas protegidas por papel no front, modo mock demonstrável, guards JWT e RBAC básicos, endpoint de saúde, schema base com migration inicial e seed, build do front e do back.

### Requisitos não funcionais (resumo)

| RNF | Situação |
|-----|----------|
| 003 Segurança de credenciais | Parcial: bcrypt custo 10, segredo JWT com valor padrão aceito até em produção. |
| 005 Concorrência | Pendente: sem transação na reserva e sem índice único parcial. |
| 007 Isolamento multi-tenant | Parcial: `tenantId` filtrado à mão em cada service, sem extensão do Prisma. |
| 009 Prontuário/LGPD | Pendente. |
| 011 Logs estruturados | Pendente. |
| 012 Qualidade de código | Parcial: TypeScript estrito; sem ESLint, Prettier e CI. |
| 013 Abuso e ataques | Parcial: helmet sim; throttler não; CORS padrão `*`. |
| 015 Swagger | Pendente. |

---

## 4. Bugs e riscos encontrados

### 4.1 Impedem o funcionamento

| # | Problema | Onde |
|---|----------|------|
| B1 | 13 dos 23 testes do front falham: não existe configuração do Vitest com `jsdom` e `setupFiles` (o `setup.ts` existe, mas nada o carrega). | `frontend/vite.config.ts` |
| B2 | Em modo API, solicitar consulta sempre falha com 400: o front não envia `patientId`, que o back exige. | `frontend/src/services/appointmentService.ts`, `backend/src/modules/appointments/schemas.ts` |
| B3 | `Appointment.availabilityId` é `@unique`: depois de uma recusa ou cancelamento o horário nunca mais pode ser solicitado, e uma segunda solicitação para o mesmo horário quebra com erro 500 (P2002 não tratado). | `prisma/schema.prisma` |
| B4 | Cancelar uma consulta confirmada não libera `isBooked`: o horário some da agenda para sempre. | `appointments/service.ts` |
| B5 | `scheduledAt` recebe só a data do horário (meia-noite), sem a hora. | `appointments/service.ts` |
| B6 | Cadastro não cria `PatientProfile`/`PsychologistProfile`: um paciente recém-cadastrado não consegue agendar nem listar consultas. | `auth/service.ts` |
| B7 | Seed gera horários em junho/2026, que já estão no passado. | `prisma/seed.ts` |

### 4.2 Segurança (graves)

| # | Problema | Onde |
|---|----------|------|
| S1 | Cadastro público aceita `role: ADMIN` e qualquer `tenantId`: escalada de privilégio. | `auth/schemas.ts` |
| S2 | Access e refresh usam o mesmo segredo e não têm tipo: o refresh (7 dias) funciona como access token e vice-versa. | `shared/utils/jwt.ts` |
| S3 | `GET/POST /api/tenants` sem autenticação: qualquer pessoa lista e cria tenants. | `tenants/tenants.controller.ts` |
| S4 | IDOR em consultas: `patientId` vindo do corpo; qualquer usuário do tenant cancela qualquer consulta; qualquer psicólogo aceita ou recusa consultas de outro; qualquer usuário lista consultas de qualquer paciente ou psicólogo. | `appointments/*` |
| S5 | Disponibilidade: `psychologistId` vindo do corpo e remoção de horário de outro psicólogo. | `scheduling/*` |
| S6 | `GET /api/users` lista nome e e-mail de todos os usuários para qualquer autenticado. | `users/users.controller.ts` |
| S7 | Mensagens para qualquer `recipientId`, inclusive de outro tenant. | `messages/service.ts` |
| S8 | Login busca e-mail em todos os tenants (`findFirst` sem tenant), com resultado ambíguo se o e-mail existir em dois tenants. | `auth/service.ts` |

### 4.3 Organização e arquitetura

- Dois clientes Prisma: `PrismaService` (injetável, nunca usado) e o singleton `shared/prisma/prismaClient.ts` (usado por todos os services). A doc pede um único cliente com extensão multi-tenant.
- Services são funções soltas, não providers Nest; dificulta injeção e testes de integração.
- Formato de erro `{ error, details }` diferente do formato único da doc (`statusCode`, `error`, `code`, `message`, `requestId`, `timestamp`).
- Front com dados de exibição inventados no mapper (preço, nota, local), o que mascara dados ausentes no back.

### 4.4 Ambiente desta sessão

O host `binaries.prisma.sh` está bloqueado aqui, então o motor do Prisma não pode ser baixado. O cliente foi gerado com `PRISMA_SCHEMA_ENGINE_BINARY`/`PRISMA_QUERY_ENGINE_LIBRARY` apontando para um arquivo vazio, o que basta para compilar e para testes com Prisma mockado. Migrations novas foram validadas aplicando o SQL num PostgreSQL 16 local via `psql`. Na máquina da equipe, os comandos normais (`npm run prisma:generate`, `prisma migrate deploy`) funcionam.

---

## 5. Divergências de decisão técnica (doc × código)

| Tema | Documentação | Código | Recomendação |
|------|--------------|--------|--------------|
| Validação no back | class-validator | Zod | Manter Zod (funciona e tem testes). Atualizar a doc. |
| JWT | `@nestjs/jwt` + Passport | `jsonwebtoken` + guards próprios | Manter. Atualizar a doc. |
| Hash de senha | bcrypt, custo 12 | bcryptjs, custo 10 | Manter bcryptjs e tornar o custo configurável (`BCRYPT_COST=12`). |
| Cliente HTTP | Axios | `fetch` | Manter `fetch`; implementar renovação automática no `apiClient`. |
| Formulários | Mantine Form + Zod | `useState` | Adotar `@mantine/form` ao refazer cadastro e conta. |
| Tema | Índigo | Verde (`psiGreen`) | Decisão de design (Elton). |
| Rotas do front | Português (`/paciente/...`) | Inglês (`/patient/...`) | A seção 23.3 da doc manda código em inglês: manter e ajustar a tabela 16.3. |
| Papéis | PACIENTE, PSICOLOGO, ADMIN_CLINICA | PATIENT, PSYCHOLOGIST, ADMIN | Manter no código; a doc mapeia os nomes. |
| Chaves primárias | UUID | cuid | Manter cuid (trocar exige recriar o banco). |
| Refresh token | Cookie httpOnly rotativo, salvo como hash | Corpo da requisição, sem persistência | Migrar para cookie na etapa 2. |
| Disponibilidade | Blocos semanais + bloqueios | Horários pontuais | Remodelar na etapa 3. |
| Tenants | PÚBLICO (pacientes), AUTÔNOMO, CLÍNICA | Um tenant `demo` para todos | Remodelar na etapa 3. |
| Status de consulta | 8 status | 5 status | Completar na etapa 2. |
| Hospedagem | Vercel + Render | Localhost (Vercel descartada) | Decisão da equipe. |

---

## 6. Plano de continuidade

### Etapa 1: correções que impedem o funcionamento e falhas graves de segurança

| O que fazer | Arquivos | Resultado esperado |
|-------------|----------|--------------------|
| Restaurar a configuração de testes do front | `frontend/vitest.config.ts` | 23/23 testes do front passando. |
| Cadastro seguro e completo: só PATIENT/PSYCHOLOGIST, perfil criado na mesma transação, CRP obrigatório para psicólogo, senha com letras e números | `auth/schemas.ts`, `auth/service.ts` | S1 e B6 resolvidos. |
| Tipar tokens (`typ: access/refresh`), segredo de refresh opcional, segredo padrão proibido em produção, login com HTTP 200 | `shared/utils/jwt.ts`, `config/env.ts`, guards, `auth/*` | S2 resolvido. |
| Proteger tenants e usuários | `tenants.controller.ts`, `users.controller.ts` | S3 e S6 resolvidos. |
| Ciclo de consulta seguro: paciente vem do JWT, reserva em transação, dono verificado em aceitar/recusar/cancelar, liberação do horário, antecedência mínima e horizonte (RNE-013), transições inválidas com 422, vínculo criado no aceite (RNE-019), notificações básicas | `appointments/*` | B2, B3, B4, B5, S4 resolvidos; RNE-003, 013, 019 parcialmente aplicadas. |
| Migration: remover `@unique` de `availabilityId` e criar índices únicos parciais para consultas ativas | `prisma/schema.prisma`, `prisma/migrations/*` | Horário reutilizável depois de recusa/cancelamento; concorrência barrada no banco (RNF-005). |
| Disponibilidade com dono vindo do JWT, sem duplicata, sem data passada, sem remover horário com consulta ativa | `scheduling/*` | S5 resolvido. |
| Mensagens só entre paciente e psicólogo com consulta registrada (RNE-020) | `messages/service.ts` | S7 resolvido. |
| Tratar erros do Prisma (P2002 → 409, P2025 → 404) | `common/filters/app-error.filter.ts` | Fim dos 500 por conflito. |
| Seed com horários futuros e segundo psicólogo | `prisma/seed.ts` | Demo utilizável hoje. |

### Etapa 2: concluir o que está parcial (integração front ↔ API)

> Concluída em 13/12/2026 (refresh em cookie movido para a etapa 3 e `/conversations` para a etapa 4). Detalhes em [`proximos-passos.md`](proximos-passos.md) e [`log-de-progresso.md`](log-de-progresso.md).

- Mappers de consultas, notificações e mensagens no front; `availabilityService` com ramo de API.
- Cadastro real no front; `apiClient` com refresh automático ao receber 401; refresh em cookie httpOnly com rotação e hash (tabela de sessões).
- Status EXPIRADA, REAGENDADA, NAO_COMPARECEU; cancelamento tardio (RNE-015); desfecho (RF-019); reagendamento (RNE-016).
- Busca com filtros no back e lista de permissões que rejeita parâmetros desconhecidos (RF-006, RF-010), com paginação.
- Formato único de erro da seção 22.3.

### Etapa 3: remodelagem de domínio prevista na documentação

> Item 1 (sessão segura: refresh em cookie httpOnly com rotação e hash, logout no servidor, bloqueio de login RNE-023) concluído em 13/12/2026. Detalhes em [`decisões.md`](decisões.md).

- ~~Sessão segura (movida da etapa 2).~~ Feito.
- Tenants PÚBLICO/AUTÔNOMO/CLÍNICA; dados do atendimento herdam o tenant do psicólogo.
- Perfil profissional completo e regra de perfil completo (RNE-017).
- Disponibilidade semanal, bloqueios e cálculo de horários livres; consulta com `inicio`/`fim`.
- Cliente Prisma único (`PrismaService`) com extensão multi-tenant; services como providers Nest.

### Etapa 4: funcionalidades pendentes

Prontuário (guard quádruplo, AES-256-GCM, adendos, auditoria), encerramento de vínculo, auditoria via interceptor, recuperação de senha com e-mail, minha conta, termos e LGPD, clínicas e convites, dashboard com indicadores, histórico, rotinas de expiração e lembretes.

### Etapa 5: testes e validação

Integração com PostgreSQL real (branch do Neon ou Postgres local), testes de isolamento por tenant, teste de concorrência na reserva, E2E com Playwright nos fluxos da banca, k6 para RNF-002.

### Etapa 6: qualidade, segurança e operação

ESLint, Prettier e Husky; CI no GitHub Actions; Swagger em `/api/docs`; throttler e bloqueio de login; logs com pino; deploy; revisão da documentação v2.0 para refletir o estado real.

---

## 7. Decisões em aberto (dependem da equipe)

1. Ajustar o texto de status da documentação v2.0 ou concluir o código antes da avaliação.
2. Hospedagem: Vercel + Render (doc) ou execução local (decisões.md).
3. Cor primária: índigo (doc) ou verde (código).
4. Confirmar as recomendações da seção 5 para atualizar a documentação.

O acompanhamento da execução fica em [`log-de-progresso.md`](log-de-progresso.md) e [`proximos-passos.md`](proximos-passos.md).

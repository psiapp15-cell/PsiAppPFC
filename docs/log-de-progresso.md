# PsiApp — Log de Progresso

Registro das principais entregas do projeto.

## Maio/2026 — Semana 1

- Definição do escopo e decisões de arquitetura
- Setup React + Vite + Mantine
- Landing, login fake, rotas protegidas
- Layout base (sidebar, topbar)

## Maio/2026 — Semana 2

- Fluxo paciente: busca, detalhe, agendamento, minhas consultas
- Fluxo psicólogo: disponibilidade, solicitações, agenda
- Mocks centralizados em `frontend/src/mocks/data.ts`
- Services preparados para trocar mock por API

## Maio/2026 — Semana 3

- Backend inicial + schema Prisma
- Módulos: auth, users, psychologists, scheduling, appointments, etc.
- Contratos documentados em [`api_contratos.md`](api_contratos.md)

## Maio/2026 — Semana 4

- **Migração do backend para NestJS** (guards JWT/RBAC, módulos Nest)
- Testes Vitest: 28 no backend, 23 no frontend (**51 total**)
- Login real no front quando `VITE_USE_MOCKS=false`
- Seed demo no Prisma · rota `POST /auth/refresh`
- Documentação revisada ([`arquitetura.md`](arquitetura.md), decisões, entrega)
- Prints e plano Figma ([`guia.md`](guia.md))

## Pendências (8º período)

- Criar banco no Neon e rodar `prisma migrate` + `seed`
- Integração completa front ↔ back (mappers pendentes)
- Edição de perfil
- Integração busca de psicólogos (mapper API)
- Prontuário com vínculo terapêutico e auditoria

Detalhes técnicos do frontend: [`frontend/docs/PROGRESS_LOG.md`](../frontend/docs/PROGRESS_LOG.md).

## Novembro/2026: Retomada (etapa 1)

Projeto retomado depois de cerca de 6 meses parado. Diagnóstico e plano em [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

**Correções que impediam o funcionamento**

- `frontend/vitest.config.ts` recriado: 13 dos 23 testes do front falhavam por falta de `jsdom`.
- Solicitar consulta em modo API dava sempre 400 (front não envia `patientId`): agora o paciente vem do token.
- Horário recusado ou cancelado não podia mais ser solicitado (`availabilityId` único) e a 2ª solicitação dava 500: migration `20261130120000_appointment_slot_lifecycle` troca o único por índices únicos parciais (só PENDENTE/CONFIRMADA).
- Cancelamento não liberava o horário; `scheduledAt` guardava só a data; cadastro não criava perfil; seed com datas passadas.
- `RolesGuard` não funcionava sob Vitest (Reflector sem `emitDecoratorMetadata`): injeção explícita.

**Segurança**

- Cadastro público não aceita mais `ADMIN`; tokens com tipo (`typ`) e segredo de refresh opcional; API não sobe em produção com segredo de exemplo, CORS `*` ou bcrypt < 10.
- Rotas de tenants e listagem de usuários restritas ao admin.
- Consultas, disponibilidade, pacientes e vínculos com verificação de dono (fim dos IDOR).
- Mensagens só entre paciente e psicólogo com consulta registrada (RNE-020).

**Regras de negócio aplicadas**

- RNE-003 (reserva atômica + índice parcial), RNE-013 (2 h a 60 dias), RNE-015 (cancelamento tardio sinalizado), RNE-019 (vínculo criado/reativado no aceite), notificações internas de solicitação, aceite, recusa e cancelamento.
- Transição de status inválida responde 422 (antes 409); conflito de horário segue 409.

**Testes:** 121 passando (23 front + 98 back). Ver [`testes-de-automacao.md`](testes-de-automacao.md).

**Pendente para validar na máquina da equipe:** `prisma migrate deploy` no Neon + `npm run test:neon` (o ambiente da retomada não conseguiu baixar o motor do Prisma).

## Dezembro/2026: Retomada (etapa 2) — integração front ↔ API

Pré-requisito validado pela equipe em 13/12/2026: migration `20261130120000` aplicada no Neon, seed rodado e `npm run test:neon` com 15/15.

**Front em modo API (`VITE_USE_MOCKS=false`)**

- Mappers novos em `frontend/src/services/mappers/`: consultas (data e hora convertidas para São Paulo), disponibilidade, notificações (`type` → `kind`) e mensagens.
- "Minhas consultas" (paciente), "Solicitações", "Agenda" e "Painel" (psicóloga) com dados reais; cancelar e recusar pedem confirmação e aceitam motivo.
- `availabilityService` com ramo de API (`GET /scheduling/me`, criar, editar, remover); horário reservado aparece com o nome do paciente e não pode ser alterado.
- Sino de notificações no cabeçalho (paciente e psicóloga) com contador e "marcar como lida"; tela de mensagens também para o paciente, com aviso CVV/SAMU (RNE-020).
- `apiClient` com renovação automática do token ao receber 401 e volta ao login quando a sessão não pode ser renovada.
- Cadastro real de paciente e psicólogo (`@mantine/form`), com login automático e erros do backend no campo certo.
- Busca com filtros no servidor e paginação; mapper de psicólogos sem preço, nota e local inventados; corrigido o dia da semana dos horários (mostrava o dia anterior no fuso do Brasil).

**Backend**

- `GET /scheduling/me`, `PATCH /scheduling/:id`, `PATCH /notifications/:id/read` (+ aliases da doc), `GET /messages/sent`, `GET /messages/contacts`, `PATCH /messages/:id/read`.
- Status EXPIRADA, REAGENDADA e NAO_COMPARECEU (migration `20261213120000_etapa2_status_reagendamento`): reagendamento (RNE-016), desfecho `complete`/`no-show` (RNE-018) e rotina de expiração a cada 5 min (RNE-014).
- Busca `GET /psychologists` com lista fechada de filtros (400 para qualquer outro), paginação e só horários que ainda podem ser solicitados.
- Formato único de erro (doc 22.3) com `code` e `requestId`; header `x-request-id`.
- Cadastro sem `tenantId` usa o tenant público (`PUBLIC_TENANT_SLUG`).

**Testes:** 246 passando (80 front + 166 back). `test:neon` ampliado para 42 verificações (cadastro, refresh, busca, disponibilidade, mensagens, reagendamento). Ver [`testes-de-automacao.md`](testes-de-automacao.md).

**Validação no ambiente da retomada:** as três migrations aplicadas em PostgreSQL 16 local (também em transação única); API rodando contra esse banco com o motor WASM do Prisma (o nativo não baixa aqui) e `test:neon` com 42/42; expiração e desfecho conferidos no banco; fluxo completo no navegador (paciente solicita → psicóloga aceita → sino → reagendamento → recusa com motivo → mensagens → cadastro de psicólogo → renovação de sessão).

### Ajustes depois do primeiro teste da equipe (13/12/2026)

Os três problemas relatados aconteceram com o front no **modo demonstração** (`VITE_USE_MOCKS` diferente de `false`), em que nada vai para a API. Com a API real, login e mensagens já se comportavam certo; mesmo assim o modo demonstração foi corrigido e ficou visível.

- **Modo visível:** aviso "Modo demonstração" no login e no cadastro, selo fixo no canto das telas internas e linha no console (F12) dizendo o modo e a URL da API.
- **Login:** no modo demonstração o e-mail de um usuário demo decide o perfil (antes "camila" + "Sou Psicólogo" entrava como a Dra. Ana) e trocar o seletor troca o e-mail. Com a API, o seletor some: o perfil vem da conta.
- **Mensagens (modo demonstração):** cada perfil tem a sua caixa; a mensagem da Camila chega em "Recebidas" da Dra. Ana (antes aparecia em "Enviadas" para todo mundo) e gera notificação.
- **Notificações:** clicar abre a tela relacionada (nova solicitação → Solicitações; consulta confirmada → Minhas consultas › Confirmadas; nova mensagem → Mensagens) e marca como lida. Vale no sino, no painel e na tela de mensagens.
- Notificações simuladas com data legível (`01/06`, antes `2026-06-01`); busca do cabeçalho só aparece em telas largas (o cabeçalho passava da largura da tela em 1400 px).

**Testes:** 261 passando (95 front + 166 back).

## Dezembro/2026: Retomada (etapa 3, item 1), sessão segura

Base: branch `retomada-etapa2` (commit `fb3bbd0`). Em 13/12/2026 a `master` do GitHub ainda estava no commit de 01/06/2026; a etapa 2 estava só na branch e no PR #1.

**Backend**

- Tabela `Session` (migration `20261213180000_etapa3_sessao_segura`): refresh token aleatório de 256 bits, só o hash SHA-256 no banco, família de sessões, validade de 7 dias, motivo da revogação (`ROTATED`, `LOGOUT`, `REUSE_DETECTED`).
- `POST /auth/login` devolve `{ user, accessToken }` e grava o cookie `psiapp_refresh` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Secure` em produção).
- `POST /auth/refresh` lê o cookie, rotaciona a sessão e troca o cookie. Duas abas ao mesmo tempo → 409 `REFRESH_CONCORRENTE` sem revogar; cookie antigo depois de 30 s → 401 `REFRESH_REUTILIZADO`, família revogada e auditoria `SESSAO_REUTILIZADA`.
- `POST /auth/logout` (204) revoga no servidor e apaga o cookie.
- Bloqueio de login (RNE-023): 5 senhas erradas seguidas → 429 `LOGIN_BLOQUEADO` por 15 min, com auditoria. Colunas `failedLoginAttempts` e `lockedUntil` em `User`.
- CORS com credenciais (`CORS_ORIGIN` aceita lista); `cookie-parser`; limpeza de sessões vencidas na rotina de 5 min.
- Variáveis novas: `SESSION_TTL_DAYS`, `COOKIE_SECURE`, `COOKIE_SAMESITE`, `LOGIN_MAX_ATTEMPTS`, `LOGIN_LOCK_MINUTES`. Saíram `JWT_REFRESH_SECRET` e `JWT_REFRESH_EXPIRES_IN` (o refresh não é mais JWT).

**Frontend**

- `apiClient` com `credentials: 'include'`, sem refresh no `localStorage` (a chave antiga `psiapp-refresh` é apagada), renovação pelo cookie e nova tentativa quando outra aba renovou junto.
- "Sair" chama `POST /auth/logout`; a tela de login abre sem esperar a API.
- O aviso de conta bloqueada aparece no login com os minutos restantes.

**Testes:** 298 passando (103 front + 195 back); `test:neon` 53/53 num PostgreSQL 16 local; roteiro no Chrome 11/11 (ver [`testes-de-automacao.md`](testes-de-automacao.md)).


# PsiApp — Testes Automatizados

| Camada | Ferramentas |
|--------|-------------|
| Frontend | Vitest + Testing Library (`jsdom`, config em `frontend/vitest.config.ts`) |
| Backend | Vitest + Supertest + app Nest (`createApp` em `bootstrap.ts`) |

## Como rodar

```bash
# Frontend
cd frontend && npm run test:run

# Backend
cd backend && npm run test:run

# Tudo (raiz)
npm run test:all

# Integração HTTP com banco real (backend rodando + migrate + seed)
cd backend && npm run test:neon
```

## Resultado atual (13/12/2026, retomada etapa 2)

| Camada | Testes | Arquivos |
|--------|--------|----------|
| Frontend | 95 | 15 |
| Backend | 166 | 13 |
| **Total** | **261** | 28 |
| Integração (`npm run test:neon`, banco real) | 42 verificações | 1 script |

Todos passando sem banco real. No backend o Prisma é mockado para **todos** os testes em `tests/setup.ts` (helper em `tests/helpers/prisma-mock.ts`). No frontend, os testes de modo API simulam o `fetch` (nenhuma chamada de rede).

Histórico: etapa 1 (30/11/2026) terminou com 121 testes (23 front + 98 back); o `test:neon` da etapa 1 tinha 15 verificações.

## Cobertura

**Frontend:**

| Arquivo | O que cobre |
|---------|-------------|
| `services/__tests__/apiClient.test.ts` | Token e tenant no header; renovação ao receber 401 e repetição da requisição; várias requisições com 401 → uma única renovação; refresh recusado → sessão limpa e `SESSAO_EXPIRADA`; login com 401 não tenta renovar; leitura de `message`, `code`, `details` e `requestId`; backend fora do ar |
| `services/__tests__/apiMode.test.ts` | Services em modo API (`USE_MOCKS=false`): consultas (listar, solicitar sem `patientId`, cancelar/recusar com motivo, desfecho, reagendamento), disponibilidade (`/scheduling/me`, criar, editar, remover), notificações, mensagens, busca (só filtros permitidos, envelope paginado), cadastro (sem campos vazios, senha como digitada) |
| `services/mappers/__tests__/mappers.test.ts` | Consultas (UTC → São Paulo, virada de dia), disponibilidade, `type` → `kind`, mensagens, psicólogo (dia da semana corrigido, sem preço/nota inventados), rótulos de todos os status |
| `utils/__tests__/datetime.test.ts` | Conversões de data no fuso da clínica |
| `pages/__tests__/Login.test.tsx`, `LoginApiMode.test.tsx` | Modo demonstração (aviso, e-mail demo decide o perfil, seletor troca o e-mail) e modo API (sem seletor, campos vazios) |
| `services/__tests__/messageService.test.ts` | Mensagens do modo demonstração por perfil (recebida para a psicóloga, enviada para a paciente) e notificação de nova mensagem |
| `components/layout/__tests__/NotificationBell.test.tsx`, `utils/__tests__/notificationTarget.test.ts` | Clique na notificação abre a tela certa para cada tipo e perfil |
| `pages/__tests__/Register.test.tsx` | Campos por perfil, erros antes do envio, cadastro simulado, regras (senha, 18+, CRP), corpo enviado |
| `stores/__tests__/authStore.test.ts` | Login simulado, `signUp`, sessão expirada desloga |
| `services/__tests__/appointmentService.test.ts`, `psychologistService.test.ts` | Fluxos do modo demonstração |
| `pages/__tests__/PatientSearch`, `PsychologistRecord` | Telas (filtros permitidos, prontuário bloqueado) |

**Backend (NestJS):**

| Arquivo | O que cobre |
|---------|-------------|
| `health.test.ts` | `GET /health` |
| `auth.test.ts` | Validação Zod, `/auth/me` sem token |
| `refresh.test.ts` | Refresh inválido/válido, access token usado como refresh |
| `auth-service.test.ts` | Cadastro (perfil na mesma operação, ADMIN recusado, CRP, senha, idade), login (inclui e-mail ambíguo), refresh (usuário removido) |
| `jwt-env.test.ts` | Tokens tipados (`typ`), token legado recusado, regras de produção para segredos, CORS e bcrypt |
| `appointments-service.test.ts` | Solicitação (paciente do token, reserva atômica, RNE-013), aceite (dono, vínculo RNE-019, concorrência), recusa (libera horário), cancelamento (tardio RNE-015, já iniciada, admin) |
| `etapa2-appointments.test.ts` | Reagendamento (RNE-016: pedido ligado à original, regras, aceite → REAGENDADA, recusa mantém a original, cancelamento em cascata), desfecho (RNE-018), expiração (RNE-014) |
| `scheduling-messages-service.test.ts` | Disponibilidade (dono, passado, duplicata, remoção com consulta ativa) e mensagens (RNE-020) |
| `etapa2-scheduling-notifications-messages.test.ts` | `GET /scheduling/me`, edição de horário, notificação lida, caixa de entrada, contatos, notificação de nova mensagem, cadastro com tenant público |
| `psychologists-search.test.ts` | Lista exata de filtros permitidos, filtros sensíveis → 400, especialidade/abordagem/modalidade/dia/data/período, ordenação, paginação, horários solicitáveis |
| `etapa2-http.test.ts` | Formato único de erro (401, 400, 409, 404, filtro recusado), `x-request-id`, RBAC das rotas novas, envelope da busca |
| `rbac-http.test.ts` | 403 por papel em 13 rotas, tenants protegidos, cadastro ADMIN via HTTP, login 200, P2002 → 409 |
| `security.test.ts` | Rotas protegidas retornam 401 sem token |

**Integração (`scripts/test-neon-integration.mjs`, 42 verificações):** saúde, login, formato de erro, refresh, cadastro (tenant público, e-mail repetido, psicólogo sem CRP), busca (envelope, filtro sensível, filtros permitidos), `/scheduling/me` e criar/editar/remover horário, ciclo da consulta, notificações (marcar lida, de outro usuário), mensagens (contatos, envio, caixa de entrada, enviadas, notificação), reagendamento (pedido, duplicado, aceite → REAGENDADA, horário original livre) e limpeza.

Migrations `20261130120000` e `20261213120000` validadas aplicando o SQL em PostgreSQL 16 (também em transação única). Na retomada da etapa 2, a API foi executada contra esse banco local e o `test:neon` passou 42/42.

## O que falta

- Rodar `npm run test:neon` no Neon depois de aplicar a migration `20261213120000` (esperado 42/42).
- E2E Playwright versionado no repositório (fluxo login → agendar → aceitar → reagendar → mensagens), etapa 5.
- CI no GitHub Actions.

Relatório anterior (31/05/2026): [`RELATORIO_TESTES.txt`](RELATORIO_TESTES.txt).

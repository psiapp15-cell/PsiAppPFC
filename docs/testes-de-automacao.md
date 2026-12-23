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

## Resultado atual (22/12/2026)

| Camada | Resultado |
|--------|-----------|
| Backend | 323 testes, 25 arquivos; linhas 87,0%, desvios 88,4% |
| Frontend | 155 testes, 21 arquivos; linhas 64,7%, desvios 79,9% |
| Integração (`npm run test:neon`, PostgreSQL real) | 79 verificações |
| Navegador (`npm run test:e2e`) | 5 jornadas e 4 cenários de acessibilidade (25 telas). Com `E2E_ALL=1`, seis configurações: 39 execuções |
| Carga (`npm run test:carga`) | p95 a 50 req/s: busca 4,3 ms, agendamento 8,1 ms. Login: 184 ms a 5 req/s; 7,8 s a 10 req/s |
| Concorrência | 10 pacientes no mesmo horário, 50 rodadas: sempre uma única reserva |

A carga foi medida com API e banco no mesmo computador (Ryzen 7 9700X), portanto não representa o Render.

Todos passando sem banco real. No backend o Prisma é mockado para **todos** os testes em `tests/setup.ts` (helper em `tests/helpers/prisma-mock.ts`). No frontend, os testes de modo API simulam o `fetch` (nenhuma chamada de rede).

Histórico: etapa 1 (30/11/2026) terminou com 121 testes (23 front + 98 back) e `test:neon` com 15 verificações; etapa 2 (13/12/2026) com 261 testes (95 front + 166 back) e `test:neon` com 42.

## Cobertura

**Frontend:**

| Arquivo | O que cobre |
|---------|-------------|
| `services/__tests__/apiClient.test.ts` | Token e tenant no header; `credentials: 'include'` em tudo; renovação pelo cookie (sem corpo) ao receber 401 e repetição da requisição; várias requisições com 401 → uma única renovação; 409 na renovação → nova tentativa (e desiste no segundo 409); refresh recusado → sessão limpa e `SESSAO_EXPIRADA`; refresh nunca gravado no `localStorage` (chave antiga apagada); login com 401 não tenta renovar; leitura de `message`, `code`, `details` e `requestId`; backend fora do ar |
| `services/__tests__/apiMode.test.ts` | Services em modo API (`USE_MOCKS=false`): login guarda só o access, logout chama `POST /auth/logout` (e sai mesmo sem conexão), consultas (listar, solicitar sem `patientId`, cancelar/recusar com motivo, desfecho, reagendamento), disponibilidade (`/scheduling/me`, criar, editar, remover), notificações, mensagens, busca (só filtros permitidos, envelope paginado), cadastro (sem campos vazios, senha como digitada) |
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
| `auth-service.test.ts` | Cadastro (perfil na mesma operação, ADMIN recusado, CRP, senha, idade), login (inclui e-mail ambíguo; abre sessão) |
| `etapa3-sessao-service.test.ts` | Sessão: só o hash no banco, validade de 7 dias, rotação na mesma família, token desconhecido/vencido/encerrado, 409 dentro da janela, reuso fora da janela revoga a família e audita, rotação concorrente, logout idempotente, limpeza de sessões; bloqueio RNE-023 (contagem, 5ª tentativa → 429 e auditoria, conta bloqueada recusa a senha certa, bloqueio vencido, contador zerado) |
| `etapa3-sessao-http.test.ts` | Login devolve `{ user, accessToken }` e cookie `HttpOnly`/`SameSite=Strict`/`Path=/api/auth`; refresh sem cookie, com corpo antigo, com cookie (rotação), 409 sem apagar o cookie, reuso → 401 e cookie apagado; logout 204 com e sem cookie; 429 no formato único; CORS com credenciais só para a origem do front |
| `jwt-env.test.ts` | Access tipado (`typ`), refresh JWT antigo e token sem tipo recusados, regras de produção (segredo, CORS, bcrypt, cookie Secure), padrões da sessão, `SameSite=None` exige Secure, lista de origens do CORS, `.env` antigo continua válido |
| `appointments-service.test.ts` | Solicitação (paciente do token, reserva atômica, RNE-013), aceite (dono, vínculo RNE-019, concorrência), recusa (libera horário), cancelamento (tardio RNE-015, já iniciada, admin) |
| `etapa2-appointments.test.ts` | Reagendamento (RNE-016: pedido ligado à original, regras, aceite → REAGENDADA, recusa mantém a original, cancelamento em cascata), desfecho (RNE-018), expiração (RNE-014) |
| `scheduling-messages-service.test.ts` | Disponibilidade (dono, passado, duplicata, remoção com consulta ativa) e mensagens (RNE-020) |
| `etapa2-scheduling-notifications-messages.test.ts` | `GET /scheduling/me`, edição de horário, notificação lida, caixa de entrada, contatos, notificação de nova mensagem, cadastro com tenant público |
| `psychologists-search.test.ts` | Lista exata de filtros permitidos, filtros sensíveis → 400, especialidade/abordagem/modalidade/dia/data/período, ordenação, paginação, horários solicitáveis |
| `etapa2-http.test.ts` | Formato único de erro (401, 400, 409, 404, filtro recusado), `x-request-id`, RBAC das rotas novas, envelope da busca |
| `rbac-http.test.ts` | 403 por papel em 13 rotas, tenants protegidos, cadastro ADMIN via HTTP, login 200, P2002 → 409 |
| `security.test.ts` | Rotas protegidas retornam 401 sem token |

**Integração (`scripts/test-neon-integration.mjs`):** saúde, login, formato de erro, sessão segura (cookie `HttpOnly`/`SameSite=Strict`, refresh sem cookie, rotação, 409 da outra aba, reuso depois de 30 s → família revogada, logout, CORS com credenciais), cadastro (tenant público, bloqueio após 5 senhas erradas só no paciente criado no teste, e-mail repetido, psicólogo sem CRP), busca (envelope, filtro sensível, filtros permitidos), `/scheduling/me` e criar/editar/remover horário, ciclo da consulta, notificações (marcar lida, de outro usuário), mensagens (contatos, envio, caixa de entrada, enviadas, notificação), reagendamento (pedido, duplicado, aceite → REAGENDADA, horário original livre) e limpeza.

Migrations `20261130120000` e `20261213120000` validadas aplicando o SQL em PostgreSQL 16 (também em transação única). Na retomada da etapa 2, a API foi executada contra esse banco local e o `test:neon` passou 42/42.

Etapa 3 (13/12/2026): as 4 migrations aplicadas em sequência num PostgreSQL 16 limpo, seed rodado e API executada contra ele: `test:neon` 53/53. No Chrome (front em modo API + API local): login grava o cookie `HttpOnly`/`SameSite=Strict`, o JavaScript da página não vê o cookie, `localStorage` sem refresh, access vencido é renovado sozinho pelo cookie (rotação), segunda aba continua logada, "Sair" chama o logout e o cookie some, conta bloqueada mostra "Muitas tentativas de login. Tente novamente em 14 minutos."

## O que falta

- Sessões de usabilidade (SUS) com usuários.
- Primeira execução do trabalho "Integração, E2E e acessibilidade" no GitHub, que ocorre no próximo pull request.
- Medição de desempenho no ambiente publicado.

Relatório anterior (31/05/2026): [`RELATORIO_TESTES.txt`](RELATORIO_TESTES.txt).

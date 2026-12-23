# PsiApp: Próximos Passos

Atualizado em 13/12/2026 (retomada, etapa 3, item 1 concluído). Diagnóstico completo e plano detalhado em [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

> **22/12/2026:** os 25 requisitos funcionais, os testes E2E e o teste de carga foram concluídos. A situação atual está no [`README`](../README.md); o texto abaixo é o registro de 13 a 15/12.

## Situação das etapas

| Etapa | Tema | Situação |
|-------|------|----------|
| 1 | Correções que impedem o funcionamento + segurança grave | **Concluída** (30/11/2026; validada no Neon em 13/12/2026, 15/15) |
| 2 | Concluir o que está parcial (integração front ↔ API) | **Concluída** (13/12/2026), com 2 itens movidos (ver abaixo) |
| 3 | Remodelagem de domínio prevista na doc v2.0 | **Em andamento**: item 1 (sessão segura) concluído em 13/12/2026 |
| 4 | Funcionalidades pendentes (prontuário, LGPD, clínicas, rotinas...) | **Em andamento**: prontuário e encerramento de vínculo concluídos em 15/12/2026; limite de requisições e CI (etapa 6) adiantados |
| 5 | Testes com banco real, E2E, carga | Pendente |
| 6 | Qualidade, CI, Swagger, deploy, revisão da doc | Pendente |

## Antes de seguir (na máquina da equipe)

Passo a passo completo, com roteiro no navegador: [`etapa3-como-testar.md`](etapa3-como-testar.md).

1. Conferir que a `master` do GitHub tem a etapa 2 (em 13/12/2026 o remoto ainda estava no commit de 01/06; a etapa 2 estava só na branch `retomada-etapa2`).
2. `cd backend && npm install` (entrou `cookie-parser`) e `npm run prisma:generate`.
3. `npx prisma migrate deploy` (aplica `20261213180000_etapa3_sessao_segura`).
4. `npm run dev` e, em outro terminal, `npm run test:neon`. Esperado: **53/53** (leva uns 35 s).
5. Front: `npm run dev`, entrar, conferir o cookie `psiapp_refresh` em F12 → Application → Cookies.

## Etapa 3, item 1: sessão segura (feito em 13/12/2026)

| Item | Situação |
|------|----------|
| Tabela `Session` (hash SHA-256 do refresh, família, validade, motivo da revogação) | Feito (migration `20261213180000`) |
| Refresh opaco em cookie `HttpOnly`/`SameSite=Strict`/`Path=/api/auth`, `Secure` em produção | Feito |
| Rotação a cada renovação, detecção de reuso (revoga a família) e janela de 30 s para duas abas | Feito |
| `POST /auth/logout` revogando no servidor | Feito |
| Bloqueio após 5 senhas erradas por 15 min (RNE-023), 429 `LOGIN_BLOQUEADO`, auditoria | Feito (duração a conferir no PDF) |
| CORS com credenciais; `apiClient` com `credentials: 'include'` e sem refresh no `localStorage` | Feito |
| Limpeza de sessões vencidas na rotina de 5 min | Feito |

## Etapa 2: o que foi feito

| Item | Situação |
|------|----------|
| Mapper de consultas; "Minhas consultas", "Solicitações", "Agenda" e "Painel" com dados reais | Feito |
| `availabilityService` com ramo de API + `GET /scheduling/me` e `PATCH /scheduling/:id` | Feito |
| Notificações (`type` → `kind`, sino no cabeçalho, marcar uma/todas) e mensagens (mapper, tela para paciente e psicóloga, contatos, enviadas) | Feito |
| Renovação automática do token no `apiClient` | Feito (refresh no `localStorage`) |
| Cadastro real de paciente e psicólogo com `@mantine/form` | Feito |
| Status EXPIRADA, REAGENDADA, NAO_COMPARECEU; reagendamento; desfecho; rotina de expiração | Feito |
| Busca com filtros no back, lista de permissões (400) e paginação | Feito |
| Formato único de erro (seção 22.3) | Feito |
| Refresh em cookie httpOnly com rotação e hash (tabela de sessões) + logout no servidor | Movido para a etapa 3 (**feito**, item 1) |
| Conversas no formato da doc (`/conversations`) | **Movido para a etapa 4** |

## Pendências conhecidas (pequenas)

- Dashboard do paciente: "Próxima consulta" já é real; "Meu psicólogo", "Histórico recente", humor e metas continuam decorativos (dados de demonstração).
- Busca: localização e faixa de valor só voltam com cidade, UF e valor da sessão no perfil (etapa 3).
- Lista de especialidades do cadastro e da busca vem dos mocks (`specialtyOptions`); a doc pede lista controlada no back (etapa 3).
- Rotina de expiração usa `setInterval`; trocar por `@nestjs/schedule` junto com lembretes (etapa 4, RF-025).
- O script `test:neon` cria um paciente de teste por execução (e-mail `etapa2.teste+<número>@psiapp.dev`).

## Etapa 3: remodelagem de domínio (ordem sugerida)

1. ~~**Sessão segura**~~ Feito em 13/12/2026 (ver acima). Fica para depois: access token só em memória, tela "sessões ativas" com "sair de todos os aparelhos", revogar sessões ao trocar a senha (quando existir a troca de senha, etapa 4).
2. **Tenants PÚBLICO/AUTÔNOMO/CLÍNICA:** cadastro de psicólogo autônomo cria o próprio tenant; dados do atendimento herdam o tenant do psicólogo (substitui `PUBLIC_TENANT_SLUG`).
3. **Perfil profissional completo:** valor da sessão, duração, cidade/UF, modalidades, lista controlada de especialidades, regra de perfil completo (RNE-017). Volta a busca por localização e valor (incluir `city`, `uf`, `maxPrice` na lista de permissões e no teste).
4. **Disponibilidade semanal + bloqueios** e cálculo de horários livres; consulta com `inicio`/`fim`.
5. **Cliente Prisma único** (`PrismaService`) com extensão multi-tenant; services como providers Nest.

## Etapas 4 a 6

Ver seção 6 de [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

# PsiApp: Próximos Passos

Atualizado em 13/12/2026 (retomada, etapa 2). Diagnóstico completo e plano detalhado em [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

## Situação das etapas

| Etapa | Tema | Situação |
|-------|------|----------|
| 1 | Correções que impedem o funcionamento + segurança grave | **Concluída** (30/11/2026; validada no Neon em 13/12/2026, 15/15) |
| 2 | Concluir o que está parcial (integração front ↔ API) | **Concluída** (13/12/2026), com 2 itens movidos (ver abaixo) |
| 3 | Remodelagem de domínio prevista na doc v2.0 | Próxima |
| 4 | Funcionalidades pendentes (prontuário, LGPD, clínicas, rotinas...) | Pendente |
| 5 | Testes com banco real, E2E, carga | Pendente |
| 6 | Qualidade, CI, Swagger, deploy, revisão da doc | Pendente |

## Antes de seguir (na máquina da equipe)

Passo a passo completo, com roteiro no navegador: [`etapa2-como-testar.md`](etapa2-como-testar.md).

1. `cd backend && npm install && npm run prisma:generate`
2. Aplicar a migration nova no Neon: `npx prisma migrate deploy` (aplica `20261213120000_etapa2_status_reagendamento`).
3. `npm run dev` e, em outro terminal, `npm run test:neon`. Esperado: **42/42**.
4. `cd frontend && npm install` (entrou `@mantine/form`).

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
| Refresh em cookie httpOnly com rotação e hash (tabela de sessões) + logout no servidor | **Movido para a etapa 3** |
| Conversas no formato da doc (`/conversations`) | **Movido para a etapa 4** |

## Pendências conhecidas (pequenas)

- Dashboard do paciente: "Próxima consulta" já é real; "Meu psicólogo", "Histórico recente", humor e metas continuam decorativos (dados de demonstração).
- Busca: localização e faixa de valor só voltam com cidade, UF e valor da sessão no perfil (etapa 3).
- Lista de especialidades do cadastro e da busca vem dos mocks (`specialtyOptions`); a doc pede lista controlada no back (etapa 3).
- Rotina de expiração usa `setInterval`; trocar por `@nestjs/schedule` junto com lembretes (etapa 4, RF-025).
- O script `test:neon` cria um paciente de teste por execução (e-mail `etapa2.teste+<número>@psiapp.dev`).

## Etapa 3: remodelagem de domínio (ordem sugerida)

1. **Sessão segura:** tabela de sessões, refresh em cookie httpOnly/Secure/SameSite=Strict com rotação e hash, `POST /auth/logout`, bloqueio após 5 tentativas (RNE-023). Ajustar o `apiClient` (`credentials: 'include'`, sem guardar o refresh no `localStorage`).
2. **Tenants PÚBLICO/AUTÔNOMO/CLÍNICA:** cadastro de psicólogo autônomo cria o próprio tenant; dados do atendimento herdam o tenant do psicólogo (substitui `PUBLIC_TENANT_SLUG`).
3. **Perfil profissional completo:** valor da sessão, duração, cidade/UF, modalidades, lista controlada de especialidades, regra de perfil completo (RNE-017). Volta a busca por localização e valor (incluir `city`, `uf`, `maxPrice` na lista de permissões e no teste).
4. **Disponibilidade semanal + bloqueios** e cálculo de horários livres; consulta com `inicio`/`fim`.
5. **Cliente Prisma único** (`PrismaService`) com extensão multi-tenant; services como providers Nest.

## Etapas 4 a 6

Ver seção 6 de [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

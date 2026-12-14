# PsiApp — Log do Frontend

Stack: React, TypeScript, Vite, Mantine UI, Zustand, TanStack Query.

## Semana 1 — Base

- Setup Vite + React + TS + Mantine
- Tema verde/bege, layout com sidebar e topbar
- Login fake com Zustand (patient / psychologist)
- Rotas protegidas
- Dashboard paciente com gráfico em SVG

## Semana 2 — Fluxos

- Busca e filtros de psicólogos
- Detalhe + agendamento (PENDENTE)
- Minhas consultas
- Painel psicólogo: disponibilidade, solicitações, agenda
- Mocks em `src/mocks/data.ts`

## Semana 3 — Integração preparada

- Services com toggle mock/real (`VITE_USE_MOCKS`)
- `apiClient` com token no header `Authorization`
- Login real quando `VITE_USE_MOCKS=false` + backend Nest em `VITE_API_URL`

## Semana 4 — Alinhamento com backend NestJS

- Documentação e contratos atualizados (`docs/api_contratos.md`)
- Testes Vitest: 23 no frontend (parte dos 51 do monorepo)
- Build de produção: `npm run build` em `frontend/`

## Pendências (8º período)

- ~~Mapper do shape da API para o tipo `Psychologist`~~ (etapa 2)
- ~~Mapper de mensagens administrativas~~ (etapa 2)
- Edição de perfil (RF-017)
- ~~Fluxo E2E com API + Neon sem mocks~~ (validado manualmente na etapa 2; E2E versionado na etapa 5)

## Dezembro/2026 — Retomada, etapa 2 (integração com a API)

- `apiClient`: refresh token guardado, renovação automática ao receber 401 (uma única chamada para várias requisições), sessão encerrada quando não dá para renovar; erros no formato único (`message`, `code`, `details`, `requestId`).
- Mappers em `src/services/mappers/`: `appointmentMapper`, `availabilityMapper`, `notificationMapper` (`type` → `kind`), `messageMapper`; `psychologistMapper` sem valores inventados e com o dia da semana corrigido.
- Telas com dados reais: Minhas consultas (cancelar com motivo, reagendar, mensagem), Solicitações (recusar com motivo, pedido de reagendamento), Agenda (desfecho e cancelamento), Disponibilidade (horário reservado bloqueado), Painel (pacientes vinculados).
- Novos: sino de notificações no cabeçalho, `/patient/messages`, componente `MessagesCenter`, `ConfirmReasonModal`, `RescheduleModal`.
- Cadastro real com `@mantine/form` (paciente e psicólogo, CRP), login automático depois do cadastro.
- Busca paginada com filtros no servidor; localização e faixa de valor só no modo demonstração (dependem do perfil completo, etapa 3).
- `src/utils/datetime.ts`: datas no fuso de São Paulo; `src/queryClient.ts` limpo no logout.
- Ajustes pós-teste: modo demonstração visível (aviso, selo, console), seletor de perfil só no modo demonstração, mensagens simuladas por perfil, clique na notificação abre a tela relacionada (`utils/notificationTarget.ts`).
- Testes: 95 (eram 23).

## Dezembro/2026: Retomada, etapa 3 (sessão segura)

- `apiClient`: `credentials: 'include'` em todas as chamadas; o refresh fica só no cookie httpOnly da API (a chave `psiapp-refresh` do `localStorage` é apagada); renovação em `POST /auth/refresh` sem corpo; 409 (outra aba renovou junto) → espera 300 ms e tenta de novo.
- `authService.logout()` limpa a sessão local e chama `POST /auth/logout`; `LoginResponse` sem `refreshToken`.
- Login mostra a mensagem de conta bloqueada (429 `LOGIN_BLOQUEADO`) com os minutos restantes.
- Testes: 103 (eram 95).

Arquitetura geral: [`../../docs/arquitetura.md`](../../docs/arquitetura.md).

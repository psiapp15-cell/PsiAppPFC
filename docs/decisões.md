# Decisões do projeto PsiApp

## Arquitetura

- Front (React) e back (NestJS) separados.
- PostgreSQL no **Neon** com `tenantId` por clínica.
- JWT + RBAC; API stateless.
- Monólito modular (sem microsserviços no MVP).

## Frontend

- **Mantine UI** — componentes e tema customizado.
- **Zustand** — sessão; **TanStack Query** — dados remotos.
- Toggle `VITE_USE_MOCKS` para demo acadêmica vs API real.

## Backend

- **NestJS** com guards JWT/RBAC e services por domínio.
- **Prisma** como ORM; migrations em `backend/prisma/migrations/`.

## Hospedagem

- Desenvolvimento e apresentação em **localhost** (Vite + Nest).
- Banco em **Neon** (nuvem).
- Não utilizamos Vercel neste repositório (foi apenas teste descartado).

## Segurança

- bcrypt, prontuário 501, filtros de busca sem critérios sensíveis.

## Retomada (30/11/2026)

Registro das decisões tomadas na etapa 1. Contexto em [`retomada-diagnostico-e-plano.md`](retomada-diagnostico-e-plano.md).

| Decisão | Motivo |
|---------|--------|
| Documentação v2.0 tratada como especificação alvo; o código é a referência do que existe. | O PDF declara a v1.0.0 concluída, mas o código está no estágio do 7º período. |
| Manter Zod, `jsonwebtoken`, `bcryptjs`, `fetch` e IDs `cuid`. | Funcionam e têm testes; trocar seria retrabalho sem ganho. A doc deve ser ajustada (seção 5 do diagnóstico). |
| Horário guarda histórico de consultas; unicidade só para consultas ativas via **índice único parcial** em SQL. | Atende RNE-003/RNF-005 sem remodelar a disponibilidade agora. O Prisma 5 não representa índice parcial: ao gerar migration nova, remover `DROP INDEX "Appointment_active_*"` se aparecer. |
| `isBooked` = horário reservado por consulta ativa (vale já na solicitação PENDENTE). | Doc (RNE-003): o horário fica reservado enquanto a solicitação está pendente. |
| Hora do horário interpretada em America/Sao_Paulo com offset fixo -03:00; datas persistidas em UTC. | Sem horário de verão desde 2019; doc 18.2 pede UTC no banco e exibição em São Paulo. |
| Paciente e psicólogo sempre resolvidos a partir do token; ids no corpo são ignorados ou conferidos. | Fim dos IDOR. `patientId` continua aceito (e ignorado) no corpo para não quebrar clientes antigos. |
| Transição de status inválida → 422; conflito → 409; recurso de outro usuário → 404. | Seção 22.3 da doc. |
| Tokens com claim `typ` (`access`/`refresh`); `JWT_REFRESH_SECRET` opcional. | Refresh de 7 dias funcionava como access token. |
| Validação de ambiente recusa, em produção, segredo de exemplo ou curto, CORS `*` e bcrypt < 10. | RNF-003 e RNF-013. |
| `PrismaService` passa a expor o singleton (um único cliente). | Antes havia dois clientes; a migração completa para DI fica na etapa 3. |
| Todos os testes do back usam Prisma mockado (`tests/setup.ts`). | Testes rápidos e sem banco; integração real em `npm run test:neon`. |
| Erros mantêm `error` com a mensagem e ganham `statusCode`, `message`, `timestamp`. | O front lê `error`; o formato completo da doc fica para a etapa 2. |

## Retomada, etapa 2 (13/12/2026)

Registro das decisões da integração front ↔ API. Contexto em [`proximos-passos.md`](proximos-passos.md).

| Decisão | Motivo |
|---------|--------|
| Front guarda o refresh token no `localStorage` e renova sozinho ao receber 401 (uma renovação compartilhada; se falhar, encerra a sessão). | Pedido da etapa 2 e RF-002. O cookie httpOnly com rotação e hash (tabela de sessões) continua como próximo passo: exige tabela nova, `cookie-parser`, CORS com credenciais e logout no servidor. |
| `GET /scheduling/me` resolve o perfil do psicólogo pelo token. | O front conhece o id do usuário, não o do perfil. |
| Cadastro sem `tenantId` usa o tenant público (`PUBLIC_TENANT_SLUG`, padrão `demo`). | O front não tem como saber o id do tenant. Provisório até a remodelagem PÚBLICO/AUTÔNOMO/CLÍNICA (etapa 3). `VITE_TENANT_ID` continua opcional. |
| Formato único de erro da doc 22.3: `error` passa a ser o nome do status HTTP e o texto fica em `message`; entram `code` e `requestId`. | Doc 22.3. O front lê `message` (com reserva em `error` para não quebrar com API antiga). |
| `GET /psychologists` devolve envelope `{ items, page, pageSize, total }` e recusa parâmetros fora da lista (400 `FILTRO_NAO_PERMITIDO`). | RF-006 e RF-010. A lista exata é conferida por teste para não ser ampliada sem revisão. |
| Filtros de modalidade, dia, data e período são aplicados em memória sobre os horários livres (até 60 dias). | O dia da semana depende do fuso e o volume do MVP é pequeno. Com a disponibilidade semanal (etapa 3) o filtro pode ir para SQL. |
| Localização e faixa de valor somem da busca em modo API; o mapper não inventa preço, nota nem local ("Valor a combinar", "Novo na plataforma"). | Esses dados só existem com o perfil profissional completo (etapa 3); antes o mapper mostrava valores fixos falsos. |
| Status EXPIRADA, REAGENDADA e NAO_COMPARECEU e a coluna `originAppointmentId` (migration `20261213120000`). Um pedido de reagendamento pendente por consulta (índice único parcial). | Doc 17.5, RNE-014, RNE-016 e RNE-018. |
| Reagendamento só com o mesmo psicólogo; cancelar a consulta original cancela o pedido pendente dela. | A doc não prevê trocar de profissional no reagendamento; manter um pedido "órfão" confundiria a agenda. |
| Após REALIZADA/NAO_COMPARECEU o horário (já passado) continua `isBooked = true`. | Liberar um horário passado do dia de hoje faria ele reaparecer como livre. |
| Expiração (RNE-014) com `setInterval` de 5 min iniciado no `main.ts` (não roda nos testes). | Evita adicionar `@nestjs/schedule` antes da etapa 4 (RF-025); a função `expireOverdue` já é a que o `@Cron` vai chamar. |
| Mensagens: rotas novas `sent`, `contacts` e `:id/read`; envio notifica o destinatário (`NEW_MESSAGE`). Conversas (`/conversations`) ficam para a etapa 4. | RF-011/RF-013 com o menor desvio do que já existe. |
| Formulário de cadastro com `@mantine/form` e validação por função (mesmas regras do Zod do backend). | Plano da retomada. Evita adicionar Zod e resolver no front só para um formulário. |
| `queryClient` único (`src/queryClient.ts`), limpo no logout e na expiração da sessão. | Sem isso, o próximo usuário via por instantes dados em cache do anterior. |
| Modo demonstração sempre visível (aviso no login/cadastro, selo fixo, log no console). | A equipe testou achando que estava na API; o `.env` não tinha sido lido. |
| Login: seletor de perfil só no modo demonstração; nele, e-mail demo decide o perfil. Com a API o perfil vem da conta. | O seletor não tinha efeito com a API e, no modo demonstração, contradizia o e-mail digitado. |
| Clique na notificação abre a tela relacionada (`utils/notificationTarget.ts`) e marca como lida. | RF-013: a notificação é o atalho para agir (ex.: nova solicitação → Solicitações). |

## Retomada, etapa 3, item 1: sessão segura (13/12/2026)

| Decisão | Motivo |
|---------|--------|
| Refresh token opaco (32 bytes aleatórios em base64url) em vez de JWT; o banco guarda só o SHA-256 na tabela `Session`. | Doc: "cookie httpOnly rotativo, salvo como hash". Com o valor aleatório de 256 bits, SHA-256 basta (não há senha para adivinhar) e permite buscar a sessão pelo hash. `JWT_REFRESH_SECRET` e `JWT_REFRESH_EXPIRES_IN` deixaram de ser lidos. |
| Access token continua JWT de 15 min, no `localStorage`. | O item da etapa 3 pede tirar só o refresh do navegador. Levar o access para a memória (e renovar ao abrir a página) é melhoria possível depois. |
| Cookie `psiapp_refresh`: `HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Secure` em produção. | Doc. Com `Path=/api/auth` o cookie só viaja para login, refresh e logout. `http://localhost:5173` → `http://localhost:3333` é o mesmo site para o navegador (a porta não conta), então `Strict` funciona no desenvolvimento. |
| Rotação com família (`familyId`): cada renovação revoga a sessão atual (`ROTATED`) e cria a próxima. Cookie rotacionado que volta depois de 30 s revoga a família inteira (`REUSE_DETECTED`) e grava `SESSAO_REUTILIZADA` na auditoria. | Padrão de detecção de roubo de refresh token: se o original e a cópia forem usados, um deles é reapresentado e a sessão cai para os dois. |
| Janela de 30 s com 409 `REFRESH_CONCORRENTE` (sem revogar) e nova tentativa no front após 300 ms. | Duas abas abertas podem renovar no mesmo instante com o mesmo cookie; sem a janela, o usuário seria deslogado por engano. |
| A rotação usa `updateMany` com `revokedAt: null` dentro da transação. | Só uma renovação concorrente vence; a outra recebe 409 em vez de criar duas sessões. |
| Validade de 7 dias renovada a cada rotação (janela deslizante). Limpeza na rotina de 5 min: apaga sessões vencidas há mais de 7 dias. | Mantém quem usa o sistema logado; guardar as revogadas por mais 7 dias deixa o reuso de um cookie antigo ainda detectável. |
| `POST /auth/logout` público, idempotente e sempre 204; revoga a família do cookie. | O usuário precisa conseguir sair mesmo com o access vencido. |
| Bloqueio de login (RNE-023): 5 erros seguidos → 15 min bloqueado, contador e data no próprio `User`; responde 429 `LOGIN_BLOQUEADO` com os minutos restantes; auditoria `LOGIN_BLOQUEADO`. Valores em `LOGIN_MAX_ATTEMPTS` e `LOGIN_LOCK_MINUTES`. | Doc pede bloqueio após 5 tentativas. **A duração de 15 min é suposição**: conferir no PDF v2.0 (RNE-023) e ajustar a variável se for outra. |
| Limitação conhecida: e-mail inexistente nunca recebe 429, então insistir 5 vezes revela se a conta existe. | Bloquear e-mails inexistentes exigiria guardar tentativas por e-mail ou por IP. Fica para o throttler da etapa 6. |
| CORS com `credentials: true`; `CORS_ORIGIN` aceita lista separada por vírgula; `*` em desenvolvimento vira "refletir a origem". Sem valor: `http://localhost:5173` em desenvolvimento e erro em produção. | Com credenciais o navegador recusa `Access-Control-Allow-Origin: *`. |
| Deploy em domínios diferentes (ex.: Vercel + Render): preferir um proxy no front (`/api` → Render) para manter o mesmo site; alternativa é `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true`. | `SameSite=Strict` não viaja entre `*.vercel.app` e `*.onrender.com`. A escolha depende da pergunta aberta sobre hospedagem. |
| Front: `credentials: 'include'` em todas as chamadas; a chave antiga `psiapp-refresh` é apagada do `localStorage`; "Sair" não espera a API. | O cookie precisa ir e voltar; o refresh antigo da etapa 2 não vale mais e não deve ficar exposto; a tela de login abre na hora mesmo sem conexão. |

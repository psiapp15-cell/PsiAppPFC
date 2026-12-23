# PsiApp — Contratos de API

Base URL: `/api` (ex.: `http://localhost:3333/api`)  
Implementação: **NestJS** · validação **Zod** · auth **JWT** · papéis **RBAC** (`JwtAuthGuard` + `RolesGuard` + `@Roles`).

Health check (fora do prefixo): `GET http://localhost:3333/health`

Atualizado em 22/12/2026 (requisitos finais; documentação v2.1).

## Convenções

- Auth: header `Authorization: Bearer <accessToken>` (JWT de 15 min com `typ: access`). O refresh token não é JWT e só existe no cookie `psiapp_refresh` (ver "Sessão").
- Multi-tenant: `tenantId` vem do JWT (header `x-tenant-id` só em rotas públicas).
- Papéis: `PATIENT`, `PSYCHOLOGIST`, `ADMIN`.
- Paciente e psicólogo de uma operação **sempre** vêm do token, nunca do corpo.
- Datas: persistidas em UTC; a hora do horário (`time`) é local de São Paulo (-03:00). `Availability.date` é meia-noite UTC do dia local.
- Cada resposta traz o header `x-request-id` (o recebido, se válido, ou um UUID novo).

### Formato único de erro (doc, seção 22.3) — etapa 2

```json
{
  "statusCode": 409,
  "error": "Conflict",
  "code": "HORARIO_INDISPONIVEL",
  "message": "O horário selecionado não está mais disponível.",
  "details": { "...": "opcional" },
  "requestId": "3f2c9a1e-7b4d-4c1a-9e55-0d8a2f6b7c10",
  "timestamp": "2026-12-13T14:05:00.000Z"
}
```

- `error` é o nome do status HTTP. O texto legível fica em `message` (**mudou na etapa 2**: antes `error` trazia o texto).
- `details` aparece em erros de validação (`{ formErrors, fieldErrors }` do Zod) e no filtro recusado.
- Códigos padrão por status: 400 `DADOS_INVALIDOS`, 401 `NAO_AUTENTICADO`, 403 `ACESSO_NEGADO`, 404 `NAO_ENCONTRADO`, 409 `CONFLITO`, 422 `REGRA_DE_NEGOCIO`, 500 `ERRO_INTERNO`, 501 `NAO_IMPLEMENTADO`.
- Códigos específicos: `VALIDACAO`, `FILTRO_NAO_PERMITIDO`, `CREDENCIAIS_INVALIDAS`, `TOKEN_INVALIDO`, `EMAIL_JA_CADASTRADO`, `TENANT_INVALIDO`, `HORARIO_INDISPONIVEL`, `HORARIO_DUPLICADO`, `HORARIO_COM_CONSULTA`, `FORA_DA_JANELA`, `TRANSICAO_INVALIDA`, `ALTERACAO_CONCORRENTE`, `REAGENDAMENTO_PENDENTE`, `MENSAGEM_NAO_PERMITIDA`.

Status: 400 validação ou filtro não permitido · 401 auth · 403 papel sem permissão · 404 não encontrado ou de outro usuário · 409 conflito de horário/duplicidade · 422 regra de negócio (transição inválida, horário fora da janela) · 501 não implementado.

---

## Autenticação

### POST /auth/register · público
Body (campos não declarados são recusados):

```json
{
  "tenantId": "opcional; sem ele usa o tenant público (PUBLIC_TENANT_SLUG, padrão demo)",
  "name": "string",
  "email": "string",
  "password": "mín. 8, letras e números",
  "role": "PATIENT | PSYCHOLOGIST",
  "phone": "opcional (paciente)",
  "birthDate": "opcional, ISO; exige 18+ (paciente)",
  "crp": "obrigatório para PSYCHOLOGIST, ex.: 06/123456",
  "specialty": "opcional", "approach": "opcional", "bio": "opcional, até 1000"
}
```

Cria usuário e perfil (paciente ou psicólogo) na mesma operação. `ADMIN` não pode ser autoatribuído (400).  
Resposta 201: `{ id, name, email, role, tenantId }` · 400 `VALIDACAO` (com `details.fieldErrors`) · 400 `TENANT_INVALIDO` · 409 `EMAIL_JA_CADASTRADO`.

### Sessão (etapa 3): cookie de renovação

- O **refresh token não aparece em nenhum corpo de resposta**. Ele vai no cookie `psiapp_refresh`: `HttpOnly`, `SameSite=Strict` (configurável em `COOKIE_SAMESITE`), `Secure` em produção (`COOKIE_SECURE`), `Path=/api/auth`, validade de 7 dias (`SESSION_TTL_DAYS`).
- O valor é aleatório (256 bits). O banco guarda só o hash SHA-256 na tabela `Session`.
- Cada `POST /auth/refresh` troca o cookie (rotação). O cookie anterior deixa de valer.
- O front precisa enviar `credentials: 'include'`; a API responde com `Access-Control-Allow-Credentials: true` para as origens de `CORS_ORIGIN` (lista separada por vírgula).

### POST /auth/login · público
Body: `{ email, password, tenantId? }` · Resposta **200**: `{ user, accessToken }` + cookie `psiapp_refresh`.  
401 `CREDENCIAIS_INVALIDAS` (também quando o e-mail existe em mais de um tenant e `tenantId` não foi informado).  
429 `LOGIN_BLOQUEADO` (RNE-023): após 5 senhas erradas seguidas (`LOGIN_MAX_ATTEMPTS`) a conta fica bloqueada por 15 minutos (`LOGIN_LOCK_MINUTES`), até para a senha certa. `details.retryAfterSeconds` diz quanto falta; a mensagem já traz os minutos. Login certo zera o contador.

### GET /auth/me · autenticado

### POST /auth/refresh · público (cookie)
Sem corpo: lê o cookie `psiapp_refresh`. Resposta 200: `{ accessToken }` + cookie novo (rotação). Papel e tenant vêm do banco.

| Resposta | Quando | Cookie |
|---|---|---|
| 401 `TOKEN_INVALIDO` | Sem cookie, sessão desconhecida, vencida ou encerrada por logout | apagado |
| 409 `REFRESH_CONCORRENTE` | O mesmo cookie foi renovado há menos de 30 s (duas abas ao mesmo tempo). Nada é revogado; o front espera e tenta de novo | mantido |
| 401 `REFRESH_REUTILIZADO` | Cookie já rotacionado voltou depois de 30 s (possível cópia). Todas as sessões daquele login são revogadas e a ação vai para a auditoria (`SESSAO_REUTILIZADA`) | apagado |

O front chama esta rota sozinho ao receber 401 (ver "Integração frontend"). O corpo `{ refreshToken }` da etapa 2 não é mais lido.

### POST /auth/logout · público (cookie)
Sem corpo. Revoga a sessão do cookie (e as anteriores da mesma família) e apaga o cookie. Resposta **204** sempre, mesmo sem cookie ou com o access token vencido.

**Etapa 5:** o access token carrega o claim `sid` (família da sessão) e o `JwtAuthGuard` confere no banco a cada chamada: família ativa, mesmo usuário e tenant, papel igual ao atual. Logout, reuso de refresh, troca de senha e mudança de papel invalidam o access token **na hora**. Tokens sem `sid` (emitidos antes) são recusados. Algoritmo fixo HS256.

### POST /auth/password · autenticado — etapa 5
Body: `{ currentPassword, newPassword }` (nova: 8 a 72 caracteres, letras e números, diferente da atual; campos extras → 400). Resposta: `{ revokedSessions }`. Revoga todas as outras sessões do usuário; a atual continua. Senha atual errada → 400 `SENHA_ATUAL_INCORRETA` e conta como tentativa errada de login (bloqueio do RNE-023 vale). Limite: `AUTH_RATE_LIMIT_PER_MINUTE`. Auditoria `SENHA_ALTERADA`.

### GET /users/me/export · autenticado — etapa 5 (LGPD)
Cópia dos próprios dados em JSON: conta, perfil, consultas, mensagens enviadas e recebidas, notificações, sessões (data e navegador) e eventos de segurança. Sem hash de senha e sem tokens. O prontuário não entra (pedido ao psicólogo, Resolução CFP 001/2009). Limite 5/min. Auditoria `DADOS_EXPORTADOS`.

---

## Psicólogos

### GET /psychologists · autenticado — busca (RF-006, RF-010)
Parâmetros aceitos (lista fechada; **qualquer outro → 400 `FILTRO_NAO_PERMITIDO`**):

| Parâmetro | Valores | Efeito |
|-----------|---------|--------|
| `specialty` | texto | especialidade igual (sem diferenciar maiúsculas) |
| `approach` | texto | abordagem contém o texto |
| `modality` | `online`, `presencial`, `hibrido` (qualquer caixa) | ao menos um horário livre nessa modalidade |
| `weekday` | `dom`, `seg`, `ter`, `qua`, `qui`, `sex`, `sab` (aceita `Sáb`, `SEG`...) | ao menos um horário livre nesse dia |
| `date` | `AAAA-MM-DD` | ao menos um horário livre nessa data |
| `period` | `manha` (6h–12h), `tarde` (12h–18h), `noite` (18h+) | ao menos um horário livre nesse período |
| `sort` | `proxima` (padrão), `nome` | ordem por próximo horário livre ou por nome |
| `page`, `pageSize` | inteiros (padrão 1 e 12; máx. 50) | paginação |

Resposta 200 (**mudou na etapa 2**, antes era uma lista):

```json
{
  "items": [
    {
      "id": "...", "crp": "CRP 06/123456", "specialty": "Ansiedade", "approach": "...", "bio": "...",
      "user": { "id": "...", "name": "Dra. Ana Costa", "email": "..." },
      "availabilities": [{ "id": "...", "date": "2026-12-15T00:00:00.000Z", "time": "14:00", "modality": "ONLINE" }],
      "nextSlot": { "id": "...", "date": "...", "time": "14:00", "modality": "ONLINE" }
    }
  ],
  "page": 1, "pageSize": 12, "total": 1
}
```

`availabilities` traz só horários que ainda podem ser solicitados (livres, de 2 h a 60 dias, RNE-013). Localização e faixa de valor dependem do perfil profissional completo (etapa 3).

### GET /psychologists/:id · autenticado
Detalhe + horários **solicitáveis** (livres, de 2 h a 60 dias), ordenados.

---

## Disponibilidade

### GET /scheduling/me · PSYCHOLOGIST — etapa 2
Horários do psicólogo autenticado de hoje (São Paulo) em diante. Cada item traz a consulta ativa, se houver:

```json
[{ "id": "...", "date": "...", "time": "14:00", "modality": "ONLINE", "isBooked": true,
   "appointments": [{ "id": "...", "status": "PENDENTE", "patient": { "user": { "name": "Camila Souza" } } }] }]
```

### GET /availability/:psychologistId · autenticado
Alias de `GET /scheduling/psychologist/:id`. **Etapa 5:** só horários livres de hoje em diante, com `{ id, psychologistId, date, time, modality }` (antes devolvia também os ocupados e os passados).

### POST /scheduling · PSYCHOLOGIST, ADMIN
Body: `{ date, time: "HH:mm", modality?: ONLINE|PRESENCIAL|HIBRIDO, psychologistId? }`.  
Psicólogo cadastra para si (`psychologistId` de outro → 403). Admin precisa informar `psychologistId` do tenant.  
422 `FORA_DA_JANELA` horário no passado · 409 `HORARIO_DUPLICADO`.

### PATCH /scheduling/:id · PSYCHOLOGIST (próprio), ADMIN — etapa 2
Body (ao menos um campo): `{ date?, time?, modality? }`.  
404 horário de outro psicólogo · 409 `HORARIO_COM_CONSULTA` (consulta PENDENTE ou CONFIRMADA) · 409 `HORARIO_DUPLICADO` · 422 data/hora no passado.

### DELETE /scheduling/:id · PSYCHOLOGIST (próprio), ADMIN
409 `HORARIO_COM_CONSULTA` se houver consulta PENDENTE ou CONFIRMADA no horário.

---

## Agendamentos

Status (doc 17.5): `PENDENTE`, `CONFIRMADA`, `RECUSADA`, `CANCELADA`, `REALIZADA`, `EXPIRADA`, `REAGENDADA`, `NAO_COMPARECEU` (os três últimos na etapa 2).

Respostas incluem `psychologist { id, specialty, user { id, name } }`, `patient { id, user { id, name } }`, `availability { id, date, time, modality }`, `scheduledAt` (início em UTC), `respondedAt`, `statusReason`, `lateCancellation`, `originAppointmentId` (pedido de reagendamento).

| De | Para | Quem | Rota |
|----|------|------|------|
| – | PENDENTE | Paciente | `POST /appointments` ou `POST /appointments/:id/reschedule` |
| PENDENTE | CONFIRMADA | Psicólogo | `PATCH /appointments/:id/accept` |
| PENDENTE | RECUSADA | Psicólogo | `PATCH /appointments/:id/reject` |
| PENDENTE / CONFIRMADA | CANCELADA | Paciente ou psicólogo, antes do início | `PATCH /appointments/:id/cancel` |
| PENDENTE | EXPIRADA | Sistema, no início sem resposta (RNE-014) | rotina a cada 5 min |
| CONFIRMADA | REAGENDADA | Sistema, quando o pedido de reagendamento é aceito (RNE-016) | (aceite do pedido) |
| CONFIRMADA | REALIZADA / NAO_COMPARECEU | Psicólogo, depois do início (RNE-018) | `PATCH /appointments/:id/complete` · `/no-show` |

Transição fora da tabela → 422 `TRANSICAO_INVALIDA`.

### POST /appointments · PATIENT
Body: `{ availabilityId, psychologistId?, notes? }` (`patientId`, se enviado, é ignorado).  
Reserva o horário na hora (fica indisponível enquanto PENDENTE ou CONFIRMADA) e notifica o psicólogo.  
201 PENDENTE · 404 horário inexistente · 409 `HORARIO_INDISPONIVEL` · 422 `FORA_DA_JANELA` (passado, menos de 2 h ou além de 60 dias).

### POST /appointments/:id/reschedule · PATIENT (dono) — etapa 2
Body: `{ availabilityId, reason? }` (horário livre do **mesmo** psicólogo).  
Cria nova solicitação PENDENTE com `originAppointmentId = :id`. A original continua CONFIRMADA até o aceite do pedido; se o pedido for recusado ou expirar, nada muda nela.  
201 · 404 consulta de outro paciente ou horário de outro psicólogo · 409 `REAGENDAMENTO_PENDENTE` (já existe pedido pendente) · 409 `HORARIO_INDISPONIVEL` · 422 consulta não confirmada, já iniciada ou mesmo horário.

### GET /appointments/me · autenticado
Paciente: as próprias. Psicólogo: as próprias. Admin: todas do tenant.

### GET /appointments/psychologist/:id · GET /appointments/patient/:id · ADMIN

### PATCH /appointments/:id/accept · PSYCHOLOGIST (responsável)
PENDENTE → CONFIRMADA; cria ou reativa o vínculo terapêutico; notifica o paciente.  
Se for pedido de reagendamento: a consulta original vira REAGENDADA e o horário dela é liberado (notificação `APPOINTMENT_RESCHEDULED`).  
404 consulta de outro psicólogo · 422 não está PENDENTE ou horário já passou · 409 `ALTERACAO_CONCORRENTE`.

### PATCH /appointments/:id/reject · PSYCHOLOGIST (responsável)
Body opcional: `{ reason? }`. PENDENTE → RECUSADA; libera o horário; notifica o paciente.

### PATCH /appointments/:id/cancel · PATIENT ou PSYCHOLOGIST da consulta
Body opcional: `{ reason? }`. PENDENTE/CONFIRMADA → CANCELADA antes do início; libera o horário; notifica a outra parte.  
CONFIRMADA com menos de 24 h: `lateCancellation = true` (RNE-015). Cancelar a original também cancela o pedido de reagendamento pendente dela. Admin → 403.

### PATCH /appointments/:id/complete · PATCH /appointments/:id/no-show · PSYCHOLOGIST (responsável) — etapa 2
CONFIRMADA → REALIZADA / NAO_COMPARECEU, só **depois** do horário de início (RNE-018). 422 `TRANSICAO_INVALIDA` antes do início ou se não estiver CONFIRMADA.

### Rotina de expiração (RNE-014) — etapa 2
`src/jobs/expiration.ts`, iniciada pelo `main.ts`: ao subir e a cada 5 minutos, PENDENTE com início atingido → EXPIRADA, horário liberado, paciente notificado (`APPOINTMENT_EXPIRED`).

---

## Notificações

Itens `{ id, type, title, message, read, createdAt }` com `type` em `APPOINTMENT_REQUEST`, `APPOINTMENT_CONFIRMED`, `APPOINTMENT_REJECTED`, `APPOINTMENT_CANCELLED`, `APPOINTMENT_EXPIRED`, `APPOINTMENT_RESCHEDULED`, `NEW_MESSAGE`, `SYSTEM`. Geradas pelo ciclo de consulta e pelas mensagens. Até 100 mais recentes.

| Rota | Descrição |
|------|-----------|
| `GET /notifications/me` (alias `GET /notifications`) | lista do usuário |
| `PATCH /notifications/me/read-all` (alias `PATCH /notifications/read-all`) | marca todas como lidas |
| `PATCH /notifications/:id/read` | marca uma como lida (de outro usuário → 404) — etapa 2 |

---

## Mensagens (RF-011, RNE-020)

Só entre paciente e psicólogo com consulta registrada entre si. Itens com `sender { id, name, role }` e `recipient { id, name, role }` (sem e-mail).

| Rota | Descrição |
|------|-----------|
| `GET /messages` (alias `/messages/me`) | recebidas |
| `GET /messages/sent` | enviadas — etapa 2 |
| `GET /messages/contacts` | com quem o usuário pode falar: `[{ id, name, role }]` (id de **usuário**) — etapa 2 |
| `POST /messages` | Body `{ recipientId, subject?, body }` (até 2.000 caracteres). Notifica o destinatário (`NEW_MESSAGE`). 403 `MENSAGEM_NAO_PERMITIDA` sem consulta · 404 destinatário fora do tenant · 422 para si mesmo |
| `PATCH /messages/:id/read` | marca recebida como lida (de outro → 404) — etapa 2 |

---

## Administração e vínculos

| Rota | Acesso |
|------|--------|
| `GET /users` | ADMIN |
| `GET /users/me` | autenticado |
| `GET /users/:id` | ADMIN ou o próprio usuário |
| `GET /tenants` | ADMIN (retorna só o próprio tenant) |
| `POST /tenants` | ADMIN |
| `GET /audit` | ADMIN |
| `GET /therapeutic-bonds` | ADMIN |
| `GET /therapeutic-bonds/me` | PSYCHOLOGIST (os próprios vínculos) |
| `GET /therapeutic-bonds/psychologist/:id` | ADMIN |
| `PATCH /therapeutic-bonds/patients/:patientId/end` | PSYCHOLOGIST (o próprio vínculo) |
| `GET /patients`, `GET /patients/:id` | PSYCHOLOGIST (só pacientes com consulta com ele) · ADMIN (tenant inteiro) |

---

## Vínculo terapêutico: encerramento (etapa 4)

### PATCH /therapeutic-bonds/patients/:patientId/end · 200
Body: `{ reason?: string (até 500) }`. Resposta: `{ patientId, status: "ENDED", endedAt }`.
O paciente recebe notificação neutra (sem o motivo); o motivo fica só no `AuditLog` (`THERAPEUTIC_BOND_END`). O prontuário passa a ser só leitura. Um novo aceite de consulta reativa o vínculo.
Erros: 404 `VINCULO_INEXISTENTE` (sem vínculo ou pendente); 422 já encerrado; 409 `VINCULO_COM_CONSULTAS` (consulta pendente ou confirmada ainda por acontecer); 409 `ALTERACAO_CONCORRENTE`.

## Segurança (etapa 5)

Relatório completo, configuração de produção e riscos residuais: [`seguranca.md`](seguranca.md).

- Busca e perfil de psicólogo não trazem mais o e-mail; `GET /patients` para psicólogo traz só identificação e nome (telefone, nascimento e e-mail só para ADMIN).
- Corpo JSON até 64 KB (acima: 413); JSON malformado: 400 sem ecoar o conteúdo.
- Toda resposta sai com `Cache-Control: no-store`, CSP `default-src 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`; HSTS em produção.
- Em produção (`ENFORCE_HTTPS`), requisição sem HTTPS → 403 `HTTPS_OBRIGATORIO`.

## Limite de requisições (RNF-013)

Por IP e por rota, janela de 1 minuto: `RATE_LIMIT_PER_MINUTE` (padrão 300); login e cadastro `AUTH_RATE_LIMIT_PER_MINUTE` (padrão 20); renovação de sessão usa o triplo desse valor (60). Acima disso: 429 `LIMITE_EXCEDIDO`. Atrás de proxy, configure `TRUST_PROXY_HOPS`.

## Prontuário (etapa 4)

Só **PSYCHOLOGIST** (o ADMIN recebe 403: não lê conteúdo clínico). Quatro verificações: token, papel, tenant do token e vínculo terapêutico do próprio psicólogo com o paciente. Ler aceita vínculo `ACTIVE`, `INACTIVE` ou `ENDED`; escrever exige `ACTIVE`. Paciente sem vínculo (ou com vínculo `PENDING`) → 404 `VINCULO_INEXISTENTE`, sem confirmar se ele existe.

O conteúdo é gravado com AES-256-GCM (`MEDICAL_RECORD_KEY`, 32 bytes em base64, obrigatória em produção); o AAD amarra o cifrado ao tenant e ao vínculo. Registros são imutáveis: não há PATCH nem DELETE; correção é adendo. Leitura e escrita gravam `AuditLog` (`MEDICAL_RECORD_READ`, `MEDICAL_RECORD_CREATE`, `MEDICAL_RECORD_ADDENDUM`), sem texto clínico no metadata; se a auditoria falhar, a operação falha.

### GET /medical-records/patients · 200
Pacientes com vínculo: `[{ patientId, patientName, bondStatus, bondStartedAt, bondEndedAt, entryCount, lastEntryAt }]`.

### GET /medical-records/patients/:patientId · 200
`{ patientId, patientName, bondStatus, canWrite, entries: [{ id, content, createdAt, addenda: [{ id, content, createdAt }] }] }`, do mais antigo ao mais novo. Auditado.

### POST /medical-records/patients/:patientId · 201
Body: `{ content: string (1–10.000), addendumOfId?: string }`. Resposta: `{ id, addendumOfId, createdAt, content }`.
Erros: 400 `VALIDACAO`; 404 vínculo ou registro original; 422 `VINCULO_INATIVO`; 422 adendo de adendo.

---

## Conta, clínica e indicadores (22/12/2026)

Todos os corpos são estritos: campo não declarado → 400.

| Rota | Acesso | Corpo ou parâmetros | Observações |
|---|---|---|---|
| `POST /auth/forgot-password` | público | `{ email }` | Resposta igual com e sem conta. Link de uso único, 30 min |
| `POST /auth/reset-password` | público | `{ token, newPassword }` | Encerra todas as sessões. Link inválido → 400 `LINK_INVALIDO` |
| `POST /auth/register-clinic` | público | `{ clinicName, name, email, password, acceptTerms: true }` | Cria tenant e gestor (201) |
| `GET /users/me/account` | autenticado | – | Dados da conta e aceites pendentes |
| `PATCH /users/me` | autenticado | `name, emailReminders`; paciente: `phone`; psicólogo: `specialty, approach, bio, sessionPriceCents, city, state, ageRange, careNotes` | `null` limpa; ausente mantém. Campo de outro papel → 400 |
| `DELETE /users/me` | paciente, psicólogo | `{ password }` | 204. Anonimiza e encerra sessões. Consulta futura → 409 |
| `POST /users/me/consents` | autenticado | – | Aceita a versão atual dos termos |
| `GET /users/me/record-requests` | paciente, psicólogo | – | Pedidos de acesso ao prontuário |
| `POST /users/me/record-requests` | paciente | `{ psychologistId }` | Prazo de 15 dias. Pedido em aberto → 409 |
| `PATCH /users/me/record-requests/:id/answer` | psicólogo | – | Marca como atendido |
| `GET /tenants/me` | gestor | – | Clínica, equipe e convites |
| `GET /tenants/me/agenda` | gestor | `from, days` (1 a 60, padrão 14) | Sem observações nem motivos |
| `POST /tenants/me/invites` | gestor | `{ email }` | Link de uso único, 7 dias |
| `DELETE /tenants/me/invites/:id` | gestor | – | Cancela o convite |
| `PATCH /tenants/me/professionals/:id` | gestor | `{ active }` | Com consulta futura → 409 |
| `GET /dashboard/psychologist` | psicólogo | – | Resumo e quatro indicadores de 30 dias (`null` = sem dados) |
| `GET /appointments/history` | paciente, psicólogo | status, período e página | Só as próprias consultas encerradas |
| `GET /audit`, `GET /audit/export` | gestor | ação, período e página | A exportação é CSV |
| `PATCH /therapeutic-bonds/psychologists/:psychologistId/end` | paciente | – | Encerra o próprio vínculo |

No cadastro (`POST /auth/register`), o aceite dos termos é obrigatório, e o convite de clínica define o tenant.

Lembretes (RF-025): a rotina de 5 minutos avisa as duas partes das consultas confirmadas das próximas 24 h, uma única vez.

---

## Integração frontend

Por padrão `VITE_USE_MOCKS=true`. Com `false` + `VITE_API_URL`, os services chamam a API e convertem as respostas com os mappers de `frontend/src/services/mappers/`.

| Service | Endpoints | Situação (etapa 3) |
|---|---|---|
| apiClient | todos | `credentials: 'include'` em tudo; guarda só o access (o refresh fica no cookie httpOnly); ao receber 401 renova em `/auth/refresh` (uma renovação para várias requisições) e repete uma vez; 409 na renovação → espera 300 ms e tenta de novo; se falhar, encerra a sessão e volta ao login; lê `message`, `code`, `details` e `requestId` dos erros |
| authService | login, register, me, logout | real; cadastro de paciente e psicólogo com `@mantine/form`, login automático após cadastro; "Sair" limpa a sessão local e chama `POST /auth/logout` |
| psychologistService | GET psychologists (paginado), GET psychologists/:id | filtros no servidor (especialidade, modalidade, dia); sem preço/avaliação inventados |
| appointmentService | appointments/* | `appointmentMapper` (data/hora em São Paulo); cancelar e recusar com motivo; reagendar; desfecho |
| availabilityService | scheduling/me, POST/PATCH/DELETE scheduling | real, com aviso de horário reservado |
| notificationService | notifications/* | `notificationMapper` (`type` → `kind`); sino no cabeçalho com contador; clique abre a tela relacionada; atualização a cada 30 s |
| messageService | messages, messages/sent, messages/contacts | `messageMapper`; tela de mensagens para paciente e psicólogo; atualização a cada 15 s |

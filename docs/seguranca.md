# Auditoria de segurança (etapa 5, 16/12/2026)

Branch `etapa5-auditoria-seguranca`. Auditoria de código do backend (NestJS + Prisma), do frontend (React + Vite), das migrations, das dependências e da configuração. Este documento **não** declara o sistema "totalmente seguro": ele registra o que foi encontrado, o que foi corrigido, como foi verificado e o que continua pendente.

## 1. Escopo e método

- Leitura de todos os controllers, services, guards, middlewares, filtro de erros, configuração (`env.ts`, `bootstrap.ts`), schema Prisma e migrations.
- Busca por padrões de risco: SQL bruto (`$queryRaw`, `$executeRaw`), `child_process`/`exec`, leitura de arquivo, chamadas HTTP de saída, `dangerouslySetInnerHTML`, `eval`, redirecionamentos com dado do usuário.
- Revisão de cada rota com id na URL (IDOR/BOLA): de onde vem o dono, o tenant e o papel.
- Histórico do git varrido em busca de segredos (URL do banco, JWT, chaves): nada encontrado.
- `npm audit` no backend e no frontend.
- Migrations executadas em PostgreSQL real (PGlite, Postgres compilado para WASM), incluindo testes dos triggers.

**Não foi feito:** teste de invasão em ambiente publicado, teste em navegador real, execução do `npm run test:neon` contra o Neon, revisão da configuração do Neon (papéis, backups) e da hospedagem (ainda não existe deploy).

## 2. Vulnerabilidades encontradas

| # | Gravidade | Problema | Situação |
|---|---|---|---|
| 1 | **ALTA** | Access token (JWT, 15 min) continuava válido depois de logout, de reuso detectado de refresh, de mudança de papel e de remoção do usuário. Quem copiasse o token tinha até 15 min de acesso a dados de saúde mesmo com a sessão encerrada. | Corrigido |
| 2 | **ALTA** | Dependências de produção do backend com falhas conhecidas: `proxy-addr` (crítica; usada quando `trust proxy` está ligado), `body-parser` (alta), `multer` (alta), `qs` e `file-type` (moderadas). | Corrigido (atualização compatível + `overrides`) |
| 3 | MÉDIA | Access token salvo no `localStorage`: qualquer XSS conseguiria copiá-lo e usá-lo fora do navegador. | Corrigido (só em memória) |
| 4 | MÉDIA | Script inline no `index.html` gravava um usuário de demonstração no `localStorage` ao abrir `/patient/*` ou `/psychologist/*` **em qualquer modo, inclusive produção**, sobrescrevendo o usuário real salvo. | Corrigido (removido; a lógica de demo continua só no modo mock) |
| 5 | MÉDIA | Sem troca de senha e sem forma de derrubar as outras sessões da conta. | Corrigido (troca de senha revoga as outras sessões) |
| 6 | MÉDIA | E-mail de todos os psicólogos ia na busca e no perfil para qualquer usuário do tenant (sem uso no front). | Corrigido |
| 7 | MÉDIA | Tabela de auditoria e registros de prontuário podiam ser alterados ou apagados direto no banco (script, console, bug futuro). | Corrigido (triggers) |
| 8 | MÉDIA | Login com sucesso, login com falha, troca de senha, exportação de dados e criação de tenant não eram auditados. | Corrigido |
| 9 | MÉDIA | Respostas com dados pessoais e de saúde sem `Cache-Control: no-store` (podiam ficar em cache de navegador ou proxy). | Corrigido |
| 10 | MÉDIA | Corpo de requisição grande demais virava **erro 500** (o erro do body-parser não era tratado), e o limite era só o padrão implícito. | Corrigido (64 KB explícito, 413 no formato padrão) |
| 11 | MÉDIA | Erro não tratado era registrado no log com a mensagem completa; erros do Prisma trazem valores da consulta (e-mail, textos). | Corrigido (em produção: só tipo, código e requestId) |
| 12 | BAIXA | Login respondia mais rápido para e-mail inexistente (sem bcrypt): dava para descobrir quais e-mails têm conta pelo tempo. | Corrigido |
| 13 | BAIXA | Senha sem tamanho máximo (bcrypt ignora após 72 bytes; senha enorme gasta CPU). | Corrigido (máx. 72) |
| 14 | BAIXA | Verificação do JWT sem algoritmo fixo. | Corrigido (HS256 fixo) |
| 15 | BAIXA | Psicólogo recebia telefone e data de nascimento de pacientes em `GET /patients` sem necessidade. | Corrigido (só ADMIN vê contato) |
| 16 | BAIXA | `GET /availability/:id` e `GET /scheduling/psychologist/:id` mostravam a agenda inteira (horários ocupados e passados) para qualquer usuário. | Corrigido (só livres e futuros) |
| 17 | BAIXA | Seed de demonstração (senha `123456`) podia rodar em produção. | Corrigido (recusa em produção) |
| 18 | BAIXA | Sem HTTPS obrigatório nem HSTS configurado explicitamente. | Corrigido (ligado em produção) |
| 19 | BAIXA | Frontend sem CSP e sem cabeçalhos de segurança. | Modelo pronto; aplicar na hospedagem |
| 20 | BAIXA | `.gitignore` não cobria `.env.production` e similares. | Corrigido |

### Verificados e sem falha encontrada

| Ataque | Por quê |
|---|---|
| SQL Injection | Só Prisma com consultas parametrizadas; nenhum SQL bruto no código. |
| XSS | React escapa todo texto; nenhum `dangerouslySetInnerHTML`/`innerHTML`/`eval`; API só devolve JSON com CSP `default-src 'none'`. |
| CSRF | Rotas de dados exigem `Authorization: Bearer` (o navegador não envia sozinho). O único cookie (refresh) é `httpOnly`, `SameSite=Strict` e só vai para `/api/auth`. |
| IDOR/BOLA | Dono, tenant e papel vêm sempre do token; cada service filtra por eles. Testado (seção 5). |
| Mass assignment | Zod descarta campos desconhecidos; cadastro e troca de senha recusam campos extras (`strict`). |
| RCE / command injection / path traversal / upload | Não há execução de comando, leitura de arquivo por parâmetro nem upload. |
| SSRF | A API não faz requisições de saída. |
| Open redirect | Navegações do front usam caminhos fixos; nenhum redirect com valor vindo da URL. |
| Clickjacking | API: `frame-ancestors 'none'` + `X-Frame-Options: DENY`. Front: o mesmo no modelo de cabeçalhos. |
| Escalada de privilégio | Cadastro público não aceita ADMIN; papel do token conferido com o banco a cada chamada (novo). |
| Segredos no repositório | Histórico do git varrido: só valores de exemplo. |

## 3. O que foi implementado

### Autenticação e sessão
- **Access token preso à sessão:** claim `sid` (família da sessão). O `JwtAuthGuard` confere no banco, a cada chamada, se a família está ativa e não vencida, se é do mesmo usuário e tenant e se o papel do usuário ainda é o do token. Revogação passa a valer na hora (custo: uma consulta indexada por requisição).
- **Troca de senha** (`POST /auth/password`): confere a senha atual, grava o novo hash, revoga as outras sessões e audita. Senha atual errada conta para o bloqueio de conta (não vira atalho de força bruta). Tela no menu do perfil.
- **Login:** bcrypt também para e-mail inexistente (tempo constante), senha até 72 caracteres, auditoria de sucesso e falha (sem senha, com navegador).
- JWT com algoritmo fixo (HS256); tokens sem `sid` recusados.
- Já existia e foi conferido: bcrypt custo 12, bloqueio após 5 erros, refresh opaco com hash no banco, rotação, detecção de reuso, cookie `httpOnly`/`Secure`/`SameSite=Strict`, limite de requisições.

### API e infraestrutura
- Cabeçalhos (helmet): CSP `default-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `nosniff`, `Cross-Origin-Resource-Policy`, HSTS de 1 ano em produção; sem `X-Powered-By`.
- `Cache-Control: no-store` em todas as respostas.
- Corpo JSON até 64 KB; 413 e 400 no formato padrão, sem ecoar o conteúdo.
- HTTPS obrigatório em produção (`ENFORCE_HTTPS`): requisição sem HTTPS → 403.
- Log de erro sem dados pessoais em produção.

### Dados e LGPD
- Minimização: e-mail do psicólogo fora da busca/perfil; contato do paciente só para ADMIN; agenda pública só com horários livres.
- **Exportação dos próprios dados** (`GET /users/me/export`, LGPD art. 18): conta, perfil, consultas, mensagens, notificações, sessões e eventos de segurança, sem hash nem tokens. Botão "Baixar meus dados" no menu do perfil.
- **Banco** (migration `20261216120000`): `AuditLog` só aceita INSERT (exceção: o `SET NULL` quando um usuário é removido); `MedicalRecord` não aceita UPDATE nem DELETE. Validado em PostgreSQL real.
- Prontuário (etapa 4, conferido): AES-256-GCM, acesso só com vínculo, leitura auditada, imutável.

### Frontend
- Access token só em memória; ao recarregar, a sessão é restaurada pelo cookie `httpOnly`. Tokens antigos do `localStorage` são apagados.
- Nenhum script inline (o tema virou `public/theme-init.js`): a CSP não precisa de `'unsafe-inline'` para scripts.
- Cabeçalhos de segurança no `vite preview` e modelo para a hospedagem (seção 7).
- Build sem source maps.

### Dependências e processo
- `npm audit fix` nos dois projetos e `overrides` no backend: `body-parser 1.20.9`, `multer 2.5.0`, `qs 6.17.2`, `file-type 21.3.2` (mesma versão maior do Nest 10).
- CI roda `npm audit --omit=dev --audit-level=critical`.
- Dependabot semanal para backend, frontend e GitHub Actions (`.github/dependabot.yml`).

## 4. Arquivos alterados

**Backend**
- `src/common/guards/jwt-auth.guard.ts`: confere a sessão no banco.
- `src/shared/utils/jwt.ts`: claim `sid`, algoritmo fixo.
- `src/modules/auth/{service,session,schemas,auth.controller}.ts`: login endurecido, troca de senha, auditoria.
- `src/bootstrap.ts`, `src/common/middleware/security.ts` (novo): cabeçalhos, `no-store`, HTTPS, limite de corpo.
- `src/common/filters/app-error.filter.ts`: erros do body-parser, log sem dados pessoais.
- `src/config/env.ts`, `.env.example`: `ENFORCE_HTTPS`.
- `src/modules/users/{service,users.controller}.ts`: exportação LGPD.
- `src/modules/psychologists/service.ts`, `src/modules/patients/service.ts`, `src/modules/scheduling/service.ts`: minimização.
- `src/modules/tenants/{tenants.controller,schemas}.ts`: auditoria e limites.
- `src/shared/errors/AppError.ts`: código `SENHA_ATUAL_INCORRETA`.
- `prisma/schema.prisma`, `prisma/migrations/20261216120000_etapa5_seguranca/`: triggers e índice.
- `prisma/seed.ts`: recusa em produção.
- `package.json`, `package-lock.json`: correções de dependências.
- Testes novos: `etapa5-sessao-token`, `etapa5-auth-hardening`, `etapa5-http-hardening`, `etapa5-acesso-dados`. Ajustados: `setup.ts` e os que assinam tokens (`sid`).

**Frontend**
- `src/services/apiClient.ts`: token em memória, renovação sem token.
- `src/stores/authStore.ts`, `src/main.tsx`: restauração da sessão pelo cookie.
- `src/services/authService.ts`, `src/components/layout/ChangePasswordModal.tsx` (novo), `src/components/layout/Topbar.tsx`: troca de senha e exportação.
- `index.html`, `public/theme-init.js` (novo): sem script inline.
- `vite.config.ts`, `vitest.config.ts`: cabeçalhos de segurança, sem source maps.
- `package-lock.json`: correções de dependências.
- Testes novos: `sessionRestore`, `ChangePasswordModal`. Ajustado: `apiClient.test.ts`.

**Repositório:** `.gitignore`, `.github/workflows/ci.yml`, `.github/dependabot.yml`, `README.md`, `docs/api_contratos.md`, este arquivo.

## 5. Testes executados

| Suíte | Resultado |
|---|---|
| Backend (Vitest + Supertest, Prisma mockado) | **255/255** (antes desta etapa: 223) |
| Frontend (Vitest + Testing Library) | **115/115** (antes: 107) |
| Typecheck e build do backend e do frontend | ok |
| Migrations 1 a 6 em PostgreSQL real (PGlite) + triggers | ok: UPDATE/DELETE em `AuditLog` e `MedicalRecord` recusados; remoção de usuário preserva o log com `userId` nulo |
| `vite preview` | cabeçalhos presentes; HTML final sem script inline; bundle sem `eval` |

Cobertura dos testes novos de segurança: sessão revogada derruba o access token; token sem `sid`, com `alg: none` ou HS512 recusado; e-mail inexistente também roda bcrypt; auditoria de login sem senha nem token; troca de senha (senha errada, conta bloqueada, revogação das outras sessões, campos extras); cabeçalhos; 413; JSON malformado sem eco; HTTPS obrigatório; log sem dado pessoal; minimização; exportação só do próprio usuário; IDOR em usuário, notificação, mensagem e prontuário; tenant sempre do token (header `x-tenant-id` ignorado); restauração de sessão pelo cookie.

**Não executado:** `npm run test:neon` (precisa do banco e da migration aplicada) e teste manual no navegador.

## 6. Riscos residuais e pendências

| Gravidade | Item | Recomendação |
|---|---|---|
| MÉDIA | ~~Recuperação de senha por e-mail não existe.~~ **Resolvido em 22/12/2026** (depende de `RESEND_API_KEY` em produção). | Implementar com provedor de e-mail: token aleatório de uso único, guardado como hash, validade de 30 min, resposta igual para e-mail existente ou não. |
| MÉDIA | Sem MFA para administrador e psicólogo (quem acessa prontuário). | TOTP obrigatório para esses papéis. |
| MÉDIA | Dependências que exigem versão maior: `@nestjs/core` 10 (moderada), `zod` 3 (alta: memória com coleções enormes; a API não recebe listas e o corpo é limitado a 64 KB), `react-router` 6 (alta: open redirect via `<Link>`/`navigate` com caminho do atacante; o app só usa caminhos fixos). Só em desenvolvimento: `vitest`/`esbuild`. | Planejar Nest 11, zod 4 e React Router 7 com testes de regressão. |
| MÉDIA | Isolamento entre tenants depende de cada consulta filtrar `tenantId` (manual). | Row Level Security no PostgreSQL ou extensão do Prisma que injete o tenant. |
| MÉDIA | A aplicação conecta ao banco com o usuário dono (padrão do Neon): pode alterar o schema e desligar os triggers. | Papel separado para a API (só DML), dono usado só nas migrations. |
| BAIXA | Cadastro responde 409 para e-mail já existente (revela que a conta existe). | Confirmação de e-mail com resposta neutra. |
| BAIXA | Limite de requisições em memória: com várias instâncias, cada uma conta separado. | Armazenamento compartilhado (Redis) para o throttler. |
| BAIXA | Mensagens e dados cadastrais ficam em texto no banco (só o prontuário é cifrado na aplicação); dependem da criptografia em disco do Neon. | Avaliar cifrar o corpo das mensagens. |
| BAIXA | Chave do prontuário em variável de ambiente, sem rotação. | KMS/secret manager e rotação com recifragem. |
| BAIXA | Retenção: notificações e auditoria não têm expurgo automático; a exclusão de conta foi implementada em 22/12/2026, com anonimização e guarda do prontuário. | Definir política de retenção com a equipe/jurídico e implementar. |
| BAIXA | Contas demo com senha `123456` existem no banco se o seed já foi rodado. | Remover ou trocar a senha antes de qualquer dado real. |
| BAIXA | CSP do front depende da hospedagem. | Aplicar os cabeçalhos da seção 7. |
| BAIXA | Backups. | Ativar e testar a restauração (PITR) no Neon. |

## 7. Configuração obrigatória em produção

Backend (`NODE_ENV=production`; a API **não sobe** sem os itens marcados com \*):

| Variável | Valor |
|---|---|
| `JWT_SECRET` \* | 32+ caracteres aleatórios |
| `MEDICAL_RECORD_KEY` \* | 32 bytes em base64; guardar backup (perder = prontuários ilegíveis) |
| `CORS_ORIGIN` \* | origem exata do front, sem `*` |
| `COOKIE_SECURE` \* | `true` (padrão em produção) |
| `BCRYPT_COST` | 12 (mínimo 10) |
| `TRUST_PROXY_HOPS` | `1` atrás de Render/Nginx/balanceador. **Sem isso, com `ENFORCE_HTTPS` ligado, toda requisição parece HTTP e recebe 403**, e o limite de requisições junta todos os usuários num IP só. |
| `ENFORCE_HTTPS` | vazio (ligado em produção) |
| `DATABASE_URL` / `DIRECT_URL` | do Neon, com `sslmode=require` |

Passos: `npx prisma migrate deploy` (aplica `20261215120000` e `20261216120000`); **não** rodar o seed (é recusado em produção).

Frontend: `VITE_USE_MOCKS=false`, `VITE_API_URL=https://...`. Cabeçalhos para a hospedagem (ajuste a origem da API):

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://images.unsplash.com; connect-src 'self' https://SUA-API; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
Cross-Origin-Opener-Policy: same-origin
```

## 8. Recomendações adicionais

- Ferramentas automáticas: Dependabot (configurado), `npm audit` no CI (configurado), CodeQL do GitHub, Semgrep, OWASP ZAP contra o ambiente de homologação.
- Monitoramento: alertas para `SESSAO_REUTILIZADA`, `LOGIN_BLOQUEADO` e picos de `LOGIN_FALHA` na tabela `AuditLog`.
- Logs estruturados (pino) com `requestId`, sem corpo de requisição.
- Teste de invasão antes de receber dados reais de pacientes.

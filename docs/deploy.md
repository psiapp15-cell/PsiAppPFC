# Deploy: Neon + Render (etapa 6)

Objetivo: deixar o PsiApp acessível pelo navegador para a banca/orientadores, em um endereço como `https://psiapp.onrender.com`.

**Arquitetura:** um único serviço web no Render entrega o site React e a API no mesmo domínio. O banco fica no Neon.

```
navegador ──HTTPS──> Render (psiapp)
                      ├─ /            site React (frontend/dist)
                      ├─ /api/*       API NestJS
                      └─ /health      checagem de saúde
                            │
                            └──TLS──> Neon (PostgreSQL)
```

Com o mesmo domínio, o cookie de sessão (`httpOnly`, `Secure`, `SameSite=Strict`) funciona sem CORS e sem proxy.

> **Somente dados fictícios.** O ambiente fica público na internet. Não cadastre dados reais de pacientes. As pendências de `docs/seguranca.md` (MFA, recuperação de senha por e-mail etc.) impedem o uso real.

---

## Roteiro rápido (faça nesta ordem)

Tempo total: cerca de 1 hora na primeira vez. Cada passo tem uma seção com os detalhes.

| # | Onde | O que fazer | Seção |
|---|---|---|---|
| 1 | GitHub | Fazer o merge do pull request da etapa 6 na `master` | 0 |
| 2 | Neon | Criar um banco vazio e copiar duas strings de conexão | 1 |
| 3 | Seu PC | Gerar a chave do prontuário | 2 |
| 4 | Render | Criar o serviço pelo Blueprint e colar 3 valores | 3 |
| 5 | Seu PC | Rodar o seed com uma senha forte de demonstração | 4 |
| 6 | Navegador | Conferir a lista de verificação | 6 |
| 7 | UptimeRobot | (opcional) Manter o serviço acordado | 7 |
| 8 | E-mail | Mandar aos orientadores o link e as contas | 11 |

### Onde guardar cada valor

Use um gerenciador de senhas (Bitwarden, 1Password, o do navegador) ou, no mínimo, um arquivo **fora** da pasta do projeto. Nenhum destes valores vai para o GitHub.

| Valor | Gerado em | Usado em | Se perder |
|---|---|---|---|
| `DATABASE_URL` (pooled) | Neon | Render e seed | copiar de novo no Neon |
| `DIRECT_URL` (direta) | Neon | Render e seed | copiar de novo no Neon |
| `MEDICAL_RECORD_KEY` | seu PC (passo 2) | Render | **prontuários gravados ficam ilegíveis para sempre** |
| `DEMO_PASSWORD` | você escolhe | seed; enviar aos orientadores | rodar o seed com uma senha nova |
| `JWT_SECRET` | Render (automático) | Render | nada grave: todos precisam entrar de novo |

## 0. Antes de começar

- [ ] Merge na `master`: no GitHub, abra o pull request da branch `etapa6-deploy-render`, confira se a aba **Checks** está verde (CI) e clique em **Merge pull request**. O Render publica só a `master`.
- [ ] Conta no [Neon](https://console.neon.tech) com acesso ao projeto do PsiApp.
- [ ] Conta no [Render](https://render.com). Entre com **GitHub** (a conta `psiapp15-cell`), para o Render enxergar o repositório.
- [ ] Node 20+ na sua máquina (`node -v` no terminal), para gerar a chave e rodar o seed.

## 1. Banco no Neon

Use um banco **separado** do que você usa em desenvolvimento. Assim os testes do dia a dia não bagunçam o que os orientadores veem, e vice-versa.

1. Crie o banco **vazio**: um projeto novo no Neon (ex.: `psiapp-producao`, região São Paulo) ou, no projeto atual, **Branches → New Branch** com a opção **schema only** (sem dados). Evite um branch comum copiado do `main`: ele traria junto as contas de teste de desenvolvimento (com senha `123456`) e o que mais estiver lá. Abaixo, esse banco é chamado de `producao`.
2. Em **Connection Details** do branch `producao`, copie duas strings (ambas com `sslmode=require`):
   - **Pooled connection** (host com `-pooler`): vai em `DATABASE_URL`.
   - **Direct connection** (host sem `-pooler`): vai em `DIRECT_URL`.

   No painel do Neon há um seletor **Connection pooling** (liga/desliga): ligado mostra a pooled, desligado mostra a direta. Exemplo do formato (valores fictícios):

   ```
   pooled:  postgresql://usuario:SENHA@ep-nome-123456-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require
   direta:  postgresql://usuario:SENHA@ep-nome-123456.sa-east-1.aws.neon.tech/neondb?sslmode=require
   ```
3. Guarde as duas num lugar seguro (gerenciador de senhas). **Não** coloque em arquivo do repositório.

## 2. Gerar a chave do prontuário

No terminal da sua máquina:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

O resultado (44 caracteres terminando em `=`) é o `MEDICAL_RECORD_KEY`.

**Guarde uma cópia fora do Render** (gerenciador de senhas). Se a chave for perdida ou trocada, os prontuários já gravados ficam ilegíveis; não existe recuperação.

## 3. Criar o serviço no Render (Blueprint)

O arquivo `render.yaml` na raiz descreve o serviço.

1. Render → **New → Blueprint** → escolha o repositório `PsiAppPFC`, branch `master`.
2. O Render lê o `render.yaml` e pede os valores marcados como manuais:

   | Variável | O que colar |
   |---|---|
   | `DATABASE_URL` | string **pooled** do Neon (passo 1) |
   | `DIRECT_URL` | string **direta** do Neon (passo 1) |
   | `MEDICAL_RECORD_KEY` | chave do passo 2 |
   | `RESEND_API_KEY` | chave do [Resend](https://resend.com). Pode ficar vazia: nenhum e-mail é enviado, e a recuperação de senha não funciona |
   | `MAIL_FROM` | remetente de um domínio verificado no Resend, ex.: `PsiApp <nao-responda@seudominio>`. Vazio usa o remetente de teste, que só entrega ao dono da conta Resend |

   Num serviço já criado, inclua as duas últimas em **Environment** antes do próximo deploy.

3. Confirme. O Render cria o serviço `psiapp` e faz o **primeiro deploy**. O build:
   1. compila o front (`VITE_USE_MOCKS=false`, `VITE_API_URL=/api`);
   2. compila a API;
   3. aplica as migrations pendentes no Neon (`prisma migrate deploy`), **só depois** de o código compilar.

   Se preferir aplicar as migrations você mesmo antes (seção 5), defina `MIGRATE_ON_DEPLOY=false` antes de confirmar.

   Os outros campos (nome `psiapp`, plano Free, região) já vêm preenchidos. O nome do serviço define o endereço: se `psiapp` já estiver em uso, o Render acrescenta letras (ex.: `psiapp-x1y2.onrender.com`). O endereço final aparece no topo da página do serviço.

4. Acompanhe em **Logs**. O primeiro build leva de 5 a 10 minutos. Sucesso quando aparecer `PsiApp API ouvindo em ...` e o status ficar **Live**.

Se o painel recusar o campo `autoDeployTrigger`, troque-o por `autoDeploy: false` no `render.yaml` (formato antigo do Render).

## 4. Criar as contas de demonstração (seed)

O plano grátis do Render não tem terminal, então o seed roda **da sua máquina**, apontando para o banco `producao`. Ele cria a clínica `demo`, dois psicólogos, uma paciente e horários livres para os próximos dias.

Em produção o seed **só roda** com `ALLOW_DEMO_SEED=true` e uma `DEMO_PASSWORD` forte: 12 a 72 caracteres, com maiúscula, minúscula e número, sem `123456`/`senha`/`psiapp`. Não existe senha padrão.

PowerShell, na pasta `backend` (as variáveis valem só para esta janela):

```powershell
cd backend
npm install
$env:NODE_ENV = "production"
$env:DATABASE_URL = "<string pooled do Neon producao>"
$env:DIRECT_URL = "<string direta do Neon producao>"
$env:ALLOW_DEMO_SEED = "true"
$env:DEMO_PASSWORD = "<senha forte escolhida por você>"
npm run prisma:seed
```

Depois feche a janela do terminal: as variáveis somem.

- A senha não aparece no log.
- Rodar de novo com outra `DEMO_PASSWORD` **troca** a senha das contas demo existentes (útil para trocar depois da banca).
- Contas criadas: `ana.costa@email.com` e `bruno.lima@email.com` (psicólogos), `camila.souza@email.com` (paciente).
- Os horários livres são criados a partir da data em que o seed roda (2 a 8 dias à frente). Para a apresentação, rode o seed poucos dias antes.

## 5. Migrations: como funcionam e o que nunca fazer

- O deploy usa `npx prisma migrate deploy`: aplica só as migrations que ainda não rodaram, na ordem, e **nunca apaga dados**.
- Se uma migration falhar, o build falha e o Render **mantém a versão anterior no ar**.
- Para conferir ou aplicar manualmente (mesmas variáveis do passo 4, sem as do seed):

  ```powershell
  npx prisma migrate status   # mostra o que falta aplicar
  npx prisma migrate deploy   # aplica o que falta
  ```

- **Nunca** rode contra o banco de produção: `prisma migrate dev`, `prisma migrate reset`, `prisma db push`. Eles podem recriar tabelas e apagar dados.
- As migrations das etapas 5 e 6 deixam `AuditLog` só de inserção e o prontuário imutável (triggers). Isso é intencional.

## 6. Conferir se está tudo certo

Abra `https://<seu-serviço>.onrender.com`:

- [ ] A landing abre, **sem** o aviso "Modo demonstração".
- [ ] Login com `camila.souza@email.com` e a `DEMO_PASSWORD` → painel do paciente.
- [ ] Recarregar a página (F5) em `/patient/dashboard` continua logado e na mesma tela.
- [ ] Busca de psicólogos mostra a Dra. Ana e o Dr. Bruno com horários.
- [ ] Solicitar consulta → entrar como `ana.costa@email.com` → aceitar → aparece em "Prontuário" para registrar.
- [ ] `https://<seu-serviço>.onrender.com/health` responde `{"status":"ativo",...}`.
- [ ] F12 → Application → Cookies: `psiapp_refresh` com `HttpOnly`, `Secure`, `SameSite=Strict`.

## 7. Serviço "dormindo" (plano grátis)

Sem acesso por 15 minutos, o serviço grátis do Render desliga. O próximo acesso leva cerca de 50 segundos para abrir. Para a banca:

- **Opção grátis:** um monitor (ex.: [UptimeRobot](https://uptimerobot.com)) chamando `https://<seu-serviço>.onrender.com/health` a cada 10 minutos. Um serviço ligado o mês todo cabe nas 750 h grátis.
- **Opção paga:** plano Starter do Render (sem hibernação).
- No mínimo: abra o link alguns minutos antes da apresentação.

## 8. Publicar uma versão nova

O `render.yaml` está com deploy **manual** (`autoDeployTrigger: "off"`): nada vai para o ar sozinho a cada push.

1. Faça o merge na `master` (pelo pull request no GitHub).
2. Render → serviço `psiapp` → **Manual Deploy → Deploy latest commit**.
3. Se algo der errado: **Rollback** para o deploy anterior. As migrations não voltam junto. Por isso toda migration deve só **adicionar** (colunas opcionais, tabelas, índices), nunca remover.

## 9. Variáveis de ambiente

Configuradas pelo `render.yaml` (não precisa mexer):

| Variável | Valor | Para quê |
|---|---|---|
| `NODE_VERSION` | `22` | versão do Node no Render |
| `NODE_ENV` | `production` | liga as checagens de produção |
| `JWT_SECRET` | gerado pelo Render | assina o token de acesso; trocar derruba todas as sessões |
| `TRUST_PROXY_HOPS` | `1` | o Render fica atrás de proxy; sem isso o HTTPS obrigatório recusa tudo (403) |
| `MIGRATE_ON_DEPLOY` | `true` | o build aplica migrations pendentes |

Você configura **manualmente** no painel:

| Variável | Valor | Observação |
|---|---|---|
| `DATABASE_URL` | Neon pooled | obrigatória |
| `DIRECT_URL` | Neon direta | obrigatória (migrations) |
| `MEDICAL_RECORD_KEY` | 32 bytes base64 | obrigatória; guardar backup |

Automáticas, sem configurar: `RENDER_EXTERNAL_URL` (o Render define; a API usa como origem do CORS), `PORT` (o Render define), `SERVE_WEB` (ligado em produção), `ENFORCE_HTTPS` (ligado em produção), `COOKIE_SECURE` (ligado em produção).

Opcionais (padrões bons): `BCRYPT_COST` (12), `SESSION_TTL_DAYS` (7), `LOGIN_MAX_ATTEMPTS` (5), `LOGIN_LOCK_MINUTES` (15), `RATE_LIMIT_PER_MINUTE` (300), `AUTH_RATE_LIMIT_PER_MINUTE` (20), `PUBLIC_TENANT_SLUG` (`demo`), `CORS_ORIGIN` (só se usar domínio próprio além do `.onrender.com`).

**Nunca** no Render: `DEMO_PASSWORD` e `ALLOW_DEMO_SEED`. Ficam só na janela do terminal durante o seed.

## 10. Problemas comuns

| Sintoma | Causa provável | O que fazer |
|---|---|---|
| Deploy falha logo ao iniciar, log cita `MEDICAL_RECORD_KEY`, `JWT_SECRET` ou `CORS_ORIGIN` | variável faltando ou inválida (a API se recusa a subir inseguro) | conferir a variável citada; a chave precisa ter exatamente 32 bytes em base64 |
| Todas as chamadas dão 403 `HTTPS_OBRIGATORIO` | `TRUST_PROXY_HOPS` ausente ou `0` | definir `1` e fazer novo deploy |
| Build falha em `prisma migrate deploy` | `DIRECT_URL` errada ou migration com erro | conferir a string direta; ver `npx prisma migrate status`; **não** usar `migrate reset` |
| Login funciona, mas ao recarregar volta para o login | cookie não gravado (acesso por `http://` ou domínio diferente) | acessar sempre pelo `https://...onrender.com` |
| Primeiro acesso demora ~50 s | serviço grátis hibernado | seção 7 |
| Seed responde "recusado" ou "DEMO_PASSWORD fraca" | proteção do seed em produção | seção 4 |

## 11. Mensagem para os orientadores (modelo)

> Link: https://<seu-serviço>.onrender.com
> Paciente: camila.souza@email.com · Psicólogos: ana.costa@email.com e bruno.lima@email.com
> Senha (todas): <DEMO_PASSWORD>
> O primeiro acesso pode levar até 1 minuto (servidor gratuito). Os dados são fictícios.

Mande a senha por um canal privado (e-mail direto ou mensagem), não em grupo aberto nem no repositório.

## 12. Depois da banca

- Trocar a senha das contas demo (seed com outra `DEMO_PASSWORD`) ou apagar o branch `producao` do Neon.
- Suspender o serviço no Render se não for mais usado.

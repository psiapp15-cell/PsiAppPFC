# Etapa 3, item 1 (sessão segura): como testar no Windows + VS Code

Passo a passo para validar na sua máquina o refresh em cookie httpOnly, a rotação, o logout no servidor e o bloqueio de login. Use o terminal do VS Code (PowerShell), dentro de `C:\projetos\PsiAppPFC`.

## 0. Conferir a `master` do GitHub

Em 13/12/2026 a `master` do GitHub ainda estava no commit "README adicionado" (01/06). A etapa 2 estava só na branch `retomada-etapa2` (PR #1). Confira:

```powershell
git fetch origin
git log origin/master --oneline -1
```

- Se aparecer `README adicionado`: a etapa 2 ainda não está na `master` do GitHub. Faça **uma** das opções:
  - **No site:** abra o PR #1 do repositório e clique em **Merge pull request**. Depois rode `git checkout master` e `git pull`.
  - **No terminal:**
    ```powershell
    git checkout master
    git merge retomada-etapa2
    git push origin master
    ```
- Se aparecer `feat: retomada etapas 1 e 2 ...`: está certo, siga em frente.

## 1. Aplicar o pacote da etapa 3

1. Salve o arquivo `etapa3-sessao-segura.patch` em `C:\projetos\` (fora da pasta do projeto).
2. No terminal:
   ```powershell
   cd C:\projetos\PsiAppPFC
   git checkout master
   git pull
   git checkout -b etapa3-sessao-segura
   git am --3way C:\projetos\etapa3-sessao-segura.patch
   git log --oneline -2
   ```
3. Esperado: o primeiro commit da lista é `feat(etapa3): sessão segura ...`.
4. Se o `git am` der erro, rode `git am --abort` e me mande a mensagem.

## 2. Backend

No terminal 1 (pare antes qualquer `npm run dev` aberto):

```powershell
cd backend
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run test:run
npm run dev
```

- `npm install` instala o `cookie-parser` (novo).
- `migrate deploy` deve aplicar **1** migration nova: `20261213180000_etapa3_sessao_segura`.
- `test:run` deve terminar com **195 passed**.
- Deixe o `npm run dev` rodando: `PsiApp API ouvindo em http://localhost:3333/api`.

### `backend\.env`

Nada é obrigatório. Confira só duas coisas:

- `CORS_ORIGIN="http://localhost:5173"` (ou a linha ausente). O cookie exige CORS com credenciais.
- Pode apagar `JWT_REFRESH_SECRET` e `JWT_REFRESH_EXPIRES_IN`: não são mais usados (deixar não quebra nada).

Variáveis novas, todas opcionais (padrões entre parênteses): `SESSION_TTL_DAYS` (7), `COOKIE_SECURE` (vazio = só em produção), `COOKIE_SAMESITE` (strict), `LOGIN_MAX_ATTEMPTS` (5), `LOGIN_LOCK_MINUTES` (15). Veja `backend\.env.example`.

## 3. Integração com o Neon

No terminal 2 (com o backend rodando):

```powershell
cd backend
npm run test:neon
```

- Esperado: **53/53 testes de integração OK**.
- No meio aparece `aguardando 31 s (janela de tolerância da rotação)...`: é normal, o teste espera o cookie antigo "envelhecer" para provar a detecção de reuso.
- O bloqueio de login é testado só no paciente criado pelo script (`etapa3.teste+<número>@psiapp.dev`). As contas demo não são bloqueadas.

## 4. Frontend

No terminal 3:

```powershell
cd frontend
npm install
npm run test:run
npm run dev
```

- `test:run` deve terminar com **103 passed**.
- Abra **http://localhost:5173** (use `localhost`, não `127.0.0.1`; ver "Se algo falhar").

## 5. Roteiro no navegador (senha dos logins demo: `123456`)

### Login e cookie

1. Aperte **F12** → aba **Network** e entre com `camila.souza@email.com`.
2. Clique na requisição `login` → **Headers** → **Response Headers**.
   - Esperado: `Set-Cookie: psiapp_refresh=...; Path=/api/auth; Expires=...; HttpOnly; SameSite=Strict`.
   - Em **Response**, só `user` e `accessToken` (sem `refreshToken`).
3. Aba **Application** → **Local Storage** → `http://localhost:5173`.
   - Esperado: `psiapp-token`, `psiapp-tenant` e `psiapp-auth`. **Não** existe mais `psiapp-refresh`.
4. Aba **Console**, digite `document.cookie` e Enter.
   - Esperado: o `psiapp_refresh` **não** aparece (o JavaScript não consegue ler o cookie httpOnly).

### Renovação automática

1. Em **Local Storage**, troque o valor de `psiapp-token` por `x`.
2. Abra outra tela (ex.: Minhas consultas).
   - Esperado: continua logado. Na aba **Network** aparece `refresh` com status 200 e um `Set-Cookie` novo (rotação).

### Duas abas

1. Com a sessão ativa, abra uma segunda aba em `http://localhost:5173/patient/dashboard`.
   - Esperado: as duas abas funcionam ao mesmo tempo.

### Sair

1. Clique em **Sair**.
   - Esperado: na aba **Network**, `logout` com status 204; a tela de login abre.
2. Tente abrir `http://localhost:5173/patient/dashboard`.
   - Esperado: volta para o login.

### Bloqueio de login (RNE-023)

Não use as contas demo neste teste.

1. Em `/register`, crie um paciente novo (ex.: `bloqueio.teste@psiapp.dev`, senha `senha1234`) e clique em **Sair**.
2. No login, erre a senha 5 vezes.
   - Da 1ª à 4ª: "Credenciais inválidas."
   - Na 5ª: "Muitas tentativas de login. Tente novamente em 15 minutos."
3. Digite a senha certa.
   - Esperado: continua bloqueado (mesma mensagem, com os minutos que faltam).
4. Para desbloquear antes dos 15 min, no **SQL Editor** do Neon:
   ```sql
   UPDATE "User" SET "lockedUntil" = NULL, "failedLoginAttempts" = 0
   WHERE email = 'bloqueio.teste@psiapp.dev';
   ```

### Conferir no banco (opcional)

No SQL Editor do Neon:

```sql
SELECT "userId", "revokedReason", "expiresAt", left("tokenHash", 12) AS hash
FROM "Session" ORDER BY "createdAt" DESC LIMIT 10;

SELECT action, "createdAt" FROM "AuditLog"
WHERE action IN ('LOGIN_BLOQUEADO', 'SESSAO_REUTILIZADA') ORDER BY "createdAt" DESC;
```

- Esperado: só hashes (64 caracteres), nunca o valor do cookie; sessões antigas com `ROTATED`, `LOGOUT` ou `REUSE_DETECTED`.

## 6. Enviar para o GitHub

O `git am` já criou o commit. Falta só enviar:

```powershell
git push -u origin etapa3-sessao-segura
```

Depois, no GitHub, abra o Pull Request da branch `etapa3-sessao-segura` para a `master` e faça o merge.

## Se algo falhar

- **Volta para o login a cada 15 min, ou logo depois de entrar:** abra o front por `http://localhost:5173` (não `127.0.0.1`) e deixe `VITE_API_URL=http://localhost:3333/api`. Com nomes diferentes (`127.0.0.1` × `localhost`) o navegador trata como sites diferentes e não envia o cookie `SameSite=Strict`.
- **Erro de CORS no console (`Access-Control-Allow-Credentials`)**: confira `CORS_ORIGIN` no `backend\.env` e reinicie o backend.
- **`prisma:generate` com `EPERM`**: pare o `npm run dev` do backend e rode de novo.
- **`test:neon` falha em "login grava cookie"**: o backend em execução é o antigo. Pare (Ctrl + C) e rode `npm run dev` de novo.
- **Conta demo bloqueada por engano**: use o `UPDATE` da seção de bloqueio trocando o e-mail.
- Toda resposta de erro traz `requestId` (header `x-request-id` na aba Network).

## Deploy (para decidir depois)

`SameSite=Strict` só funciona com front e API no mesmo site. Se a equipe escolher Vercel + Render, o caminho recomendado é um proxy no Vercel (`/api` → Render), mantendo `Strict`. A alternativa é `COOKIE_SAMESITE=none` com `COOKIE_SECURE=true`. Detalhes em [`decisões.md`](decisões.md).

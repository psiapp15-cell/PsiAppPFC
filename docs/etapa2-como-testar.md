# Etapa 2: como testar (Windows + VS Code)

Passo a passo para validar a integração front ↔ API na sua máquina. Use o terminal do VS Code (PowerShell).

## 0. Preparar a pasta

1. Extraia o zip numa pasta nova (ex.: `PsiAppPFC-etapa2`).
2. Copie os arquivos de ambiente da pasta antiga (o zip não traz `.env`):
   - `backend/.env` → mesma posição na pasta nova.
   - `frontend/.env` → mesma posição na pasta nova. Conteúdo esperado:
     ```env
     VITE_USE_MOCKS=false
     VITE_API_URL=http://localhost:3333/api
     ```
3. Opcional: no `backend/.env`, acrescente `PUBLIC_TENANT_SLUG="demo"` (já é o padrão; só precisa se o seu tenant tiver outro slug).

### Como saber se o front está usando a API

- **Modo API (certo para este teste):** a tela de login **não** tem os botões "Sou Paciente / Sou Psicólogo" e mostra "o perfil vem da sua conta". No console (F12) aparece `[PsiApp] Modo API: http://localhost:3333/api`.
- **Modo demonstração (mocks):** aparece o aviso amarelo "Modo demonstração" no login e um selo "Modo demonstração" no canto da tela. Nada vai para o backend.

Se cair no modo demonstração:

1. Confira se o arquivo está em `frontend/.env` (mesma pasta do `package.json` do front), e não em `frontend/src` nem na raiz.
2. No Windows, confira se o nome não virou `.env.txt` (no Explorador: Exibir → marcar "Extensões de nomes de arquivos"). O jeito mais seguro é criar o arquivo pelo VS Code.
3. Pare o `npm run dev` do front (Ctrl + C) e rode de novo: o Vite só lê o `.env` ao iniciar.

## 1. Backend

No terminal 1:

```powershell
cd backend
npm install
npm run prisma:generate
npx prisma migrate deploy
npm run prisma:seed
npm run test:run
npm run dev
```

- `migrate deploy` deve aplicar **1** migration nova: `20261213120000_etapa2_status_reagendamento`.
- `test:run` deve terminar com **166 passed**.
- Deixe o `npm run dev` rodando. Aparece `PsiApp API ouvindo em http://localhost:3333/api`.
- Se o `prisma:generate` der erro `EPERM` no Windows, feche qualquer `npm run dev` aberto e rode de novo.

## 2. Integração com o Neon

No terminal 2 (com o backend rodando):

```powershell
cd backend
npm run test:neon
```

Esperado: **42/42 testes de integração OK**. O script cria um paciente de teste com e-mail único (`etapa2.teste+<número>@psiapp.dev`) e cancela todas as consultas que criou.

## 3. Frontend

No terminal 3:

```powershell
cd frontend
npm install
npm run test:run
npm run dev
```

- `test:run` deve terminar com **95 passed**.
- Abra http://localhost:5173.

## 4. Roteiro no navegador (senha dos logins demo: `123456`)

| # | Quem | O que fazer | Resultado esperado |
|---|------|-------------|--------------------|
| 1 | Camila (`camila.souza@email.com`) | Encontrar psicólogos → Dra. Ana Costa → escolher horário → Solicitar consulta | Vai para Minhas consultas → Pendentes |
| 2 | Ana (`ana.costa@email.com`) | Olhar o sino no topo → Solicitações → Aceitar | Sino com contador; consulta some de Solicitações |
| 3 | Ana | Agenda | Consulta Confirmada com botão Cancelar |
| 4 | Ana | Disponibilidade | Horário com "Confirmado • Camila Souza", lápis e lixeira desativados; adicionar um horário novo funciona |
| 5 | Camila | Sino → Minhas consultas → Confirmadas → Reagendar → escolher outro horário | Aviso "Pedido de reagendamento enviado"; a consulta mostra "Reagendamento solicitado" |
| 6 | Ana | Solicitações | Pedido com etiqueta "Reagendamento"; Aceitar → a consulta antiga vira "Reagendada" (aba Encerradas da Camila) |
| 7 | Camila | Mensagens → Para: Dra. Ana Costa → escrever → Enviar | "Mensagem enviada"; Ana vê em Mensagens → Recebidas e recebe notificação |
| 8 | Ninguém logado | Cadastre-se → Sou Psicólogo → CRP `06/123456`, senha com letras e números → Criar conta | Entra direto no painel do psicólogo |
| 9 | Qualquer | Cancelar uma consulta com motivo | Modal pede confirmação; se faltar menos de 24 h para uma consulta confirmada, avisa "cancelamento tardio" |
| 10 | Ana | No sino, clicar em "Nova solicitação de consulta" | Abre a tela Solicitações e a notificação fica lida |

### Renovação automática do token

1. Logado, aperte **F12** → aba **Application** → **Local Storage** → `http://localhost:5173`.
2. Troque o valor de `psiapp-token` por `x` e abra outra tela do sistema.
   - Esperado: continua logado (o front renovou o token sozinho; o valor de `psiapp-token` muda).
3. Troque `psiapp-token` **e** `psiapp-refresh` por `x` e abra outra tela. *(Etapa 3: o refresh saiu do `localStorage` e foi para um cookie httpOnly; ver [`etapa3-como-testar.md`](etapa3-como-testar.md).)*
   - Esperado: volta para o login com o aviso "Sessão encerrada".

## Se algo falhar

- **"Não foi possível conectar à API"**: o backend não está rodando ou o `VITE_API_URL` está errado. Depois de mudar o `.env` do front, pare e rode `npm run dev` de novo.
- **`test:neon` com "perfil com 2+ horários livres" ✗**: rode `npm run prisma:seed` de novo (recria horários futuros).
- **Erro 400 "Filtro não permitido"** na busca: algum parâmetro fora da lista; ver `docs/api_contratos.md`.
- Toda resposta de erro traz `requestId`; ele aparece no header `x-request-id` (aba Network do F12) e ajuda a achar a falha.

// Teste de integração HTTP contra a API rodando com banco real (Neon ou Postgres local).
// Pré-requisitos: `npx prisma migrate deploy`, `npm run prisma:seed`
// e o backend rodando (`npm run dev`).
//
// Atenção: grava dados (cria consultas, mensagens, um horário temporário e um
// paciente de teste com e-mail único por execução). Use só em banco de desenvolvimento.
// No fim, todas as consultas criadas são canceladas e os horários voltam a ficar livres.

const base = process.env.API_BASE ?? 'http://localhost:3333';
const PASSWORD = '123456';

async function req(method, path, body, token, cookie) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, json, headers: res.headers };
}

const results = [];

function ok(name, pass, detail = '') {
  results.push({ name, pass, detail });
  console.log(`${pass ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
}

function section(title) {
  console.log(`\n--- ${title} ---`);
}

/** Cookie de sessão gravado pela resposta (etapa 3), ex.: "psiapp_refresh=abc". */
function sessionCookie(res) {
  const raw = (res.headers.getSetCookie?.() ?? []).find((c) => c.startsWith('psiapp_refresh='));
  return { raw, pair: raw?.split(';')[0] };
}

async function login(email, password = PASSWORD) {
  const res = await req('POST', '/api/auth/login', { email, password });
  return { res, token: res.json?.accessToken, cookie: sessionCookie(res), user: res.json?.user };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Dia local (São Paulo) daqui a `days` dias, AAAA-MM-DD. */
function localDay(days) {
  return new Date(Date.now() + days * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

const created = []; // consultas criadas, canceladas no fim

try {
  section('Saúde e autenticação');
  const health = await req('GET', '/health');
  ok('GET /health', health.status === 200 && health.json?.status === 'ativo', `status ${health.status}`);

  const psy = await login('ana.costa@email.com');
  ok('POST /api/auth/login (psicóloga)', psy.res.status === 200 && !!psy.token, `status ${psy.res.status}`);

  const pat = await login('camila.souza@email.com');
  ok('POST /api/auth/login (paciente)', pat.res.status === 200 && !!pat.token, `status ${pat.res.status}`);

  const me = await req('GET', '/api/auth/me', null, psy.token);
  ok('GET /api/auth/me', me.status === 200 && me.json?.email === 'ana.costa@email.com', me.json?.email);

  const bad = await req('GET', '/api/psychologists');
  ok('sem token → 401', bad.status === 401, `status ${bad.status}`);
  ok(
    'erro no formato único (code, message, requestId)',
    bad.json?.code === 'NAO_AUTENTICADO' &&
      typeof bad.json?.message === 'string' &&
      !!bad.json?.requestId &&
      bad.headers.get('x-request-id') === bad.json?.requestId,
    `${bad.json?.error} / ${bad.json?.code}`
  );

  section('Sessão segura (etapa 3)');
  const sess = await login('camila.souza@email.com');
  ok('login não devolve refreshToken no corpo', sess.res.status === 200 && sess.res.json?.refreshToken === undefined);
  ok(
    'login grava cookie httpOnly, SameSite=Strict, Path=/api/auth',
    !!sess.cookie.raw && /HttpOnly/i.test(sess.cookie.raw) && /SameSite=Strict/i.test(sess.cookie.raw) && /Path=\/api\/auth/.test(sess.cookie.raw),
    sess.cookie.raw?.replace(/=[^;]+/, '=…')
  );

  const cookieAsAccess = await req('GET', '/api/auth/me', null, sess.cookie.pair?.split('=')[1]);
  ok('valor do cookie como access → 401', cookieAsAccess.status === 401, `status ${cookieAsAccess.status}`);

  const noCookie = await req('POST', '/api/auth/refresh');
  ok('refresh sem cookie → 401', noCookie.status === 401, `status ${noCookie.status}`);

  const rotated = await req('POST', '/api/auth/refresh', null, null, sess.cookie.pair);
  const rotatedCookie = sessionCookie(rotated);
  const meRotated = await req('GET', '/api/auth/me', null, rotated.json?.accessToken);
  ok(
    'refresh com cookie → access novo que funciona + cookie novo (rotação)',
    rotated.status === 200 && meRotated.status === 200 && !!rotatedCookie.pair && rotatedCookie.pair !== sess.cookie.pair,
    `refresh ${rotated.status}, me ${meRotated.status}`
  );

  const concurrent = await req('POST', '/api/auth/refresh', null, null, sess.cookie.pair);
  ok(
    'cookie antigo logo depois (outra aba) → 409 REFRESH_CONCORRENTE',
    concurrent.status === 409 && concurrent.json?.code === 'REFRESH_CONCORRENTE',
    `status ${concurrent.status} ${concurrent.json?.code ?? ''}`
  );

  console.log('  aguardando 31 s (janela de tolerância da rotação)...');
  await sleep(31_000);
  const reused = await req('POST', '/api/auth/refresh', null, null, sess.cookie.pair);
  ok(
    'cookie antigo depois da janela → 401 REFRESH_REUTILIZADO',
    reused.status === 401 && reused.json?.code === 'REFRESH_REUTILIZADO',
    `status ${reused.status} ${reused.json?.code ?? ''}`
  );
  const familyGone = await req('POST', '/api/auth/refresh', null, null, rotatedCookie.pair);
  ok('reuso revoga a família: o cookie mais novo também cai → 401', familyGone.status === 401, `status ${familyGone.status}`);

  const sess2 = await login('camila.souza@email.com');
  const out = await req('POST', '/api/auth/logout', null, null, sess2.cookie.pair);
  const cleared = sessionCookie(out).raw ?? '';
  ok('POST /api/auth/logout → 204 e apaga o cookie', out.status === 204 && /Expires=Thu, 01 Jan 1970/.test(cleared), `status ${out.status}`);
  const afterLogout = await req('POST', '/api/auth/refresh', null, null, sess2.cookie.pair);
  ok('depois do logout o cookie não renova mais → 401', afterLogout.status === 401, `status ${afterLogout.status}`);

  const preflight = await fetch(`${base}/api/auth/refresh`, {
    method: 'OPTIONS',
    headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
  });
  ok(
    'CORS libera o front com credenciais',
    preflight.headers.get('access-control-allow-origin') === 'http://localhost:5173' &&
      preflight.headers.get('access-control-allow-credentials') === 'true',
    `${preflight.headers.get('access-control-allow-origin')} / ${preflight.headers.get('access-control-allow-credentials')}`
  );

  section('Cadastro (front)');
  const email = `etapa3.teste+${Date.now()}@psiapp.dev`;
  const reg = await req('POST', '/api/auth/register', {
    name: 'Paciente Teste Etapa 3',
    email,
    password: 'senha1234',
    role: 'PATIENT',
    birthDate: '1995-03-20',
    acceptTerms: true,
  });
  ok('POST /api/auth/register sem tenantId (tenant público) → 201', reg.status === 201, `status ${reg.status}`);
  const regLogin = await login(email, 'senha1234');
  ok('novo paciente consegue entrar', regLogin.res.status === 200, `status ${regLogin.res.status}`);

  // RNE-023: só o paciente criado nesta execução é bloqueado (nunca as contas demo).
  const wrong = [];
  for (let i = 0; i < 5; i += 1) wrong.push((await login(email, 'senhaErrada1')).res);
  ok(
    '4 senhas erradas → 401; a 5ª → 429 LOGIN_BLOQUEADO',
    wrong.slice(0, 4).every((r) => r.status === 401) && wrong[4].status === 429 && wrong[4].json?.code === 'LOGIN_BLOQUEADO',
    wrong.map((r) => r.status).join(',')
  );
  const lockedRight = await login(email, 'senha1234');
  ok('conta bloqueada recusa até a senha certa → 429', lockedRight.res.status === 429, `status ${lockedRight.res.status}`);
  const dupReg = await req('POST', '/api/auth/register', {
    name: 'Repetido',
    email,
    password: 'senha1234',
    role: 'PATIENT',
    acceptTerms: true,
  });
  ok('e-mail repetido → 409 EMAIL_JA_CADASTRADO', dupReg.status === 409 && dupReg.json?.code === 'EMAIL_JA_CADASTRADO', `status ${dupReg.status}`);
  const regPsyNoCrp = await req('POST', '/api/auth/register', {
    name: 'Psicólogo Sem CRP',
    email: `sem.crp+${Date.now()}@psiapp.dev`,
    password: 'senha1234',
    role: 'PSYCHOLOGIST',
    acceptTerms: true,
  });
  ok('psicólogo sem CRP → 400 com erro no campo', regPsyNoCrp.status === 400 && !!regPsyNoCrp.json?.details?.fieldErrors?.crp, `status ${regPsyNoCrp.status}`);

  section('Busca (RF-006 / RF-010)');
  const list = await req('GET', '/api/psychologists', null, pat.token);
  const items = list.json?.items ?? [];
  ok(
    'GET /api/psychologists → envelope paginado',
    list.status === 200 && Array.isArray(items) && typeof list.json?.total === 'number' && list.json?.pageSize === 12,
    `${items.length} de ${list.json?.total}`
  );
  const sensitive = await req('GET', '/api/psychologists?genero=feminino', null, pat.token);
  ok('filtro sensível → 400 FILTRO_NAO_PERMITIDO', sensitive.status === 400 && sensitive.json?.code === 'FILTRO_NAO_PERMITIDO', `status ${sensitive.status}`);
  const filtered = await req('GET', '/api/psychologists?specialty=Ansiedade&modality=online', null, pat.token);
  ok(
    'filtros permitidos no servidor',
    filtered.status === 200 && (filtered.json?.items ?? []).every((p) => (p.specialty ?? '').toLowerCase() === 'ansiedade'),
    `${filtered.json?.items?.length ?? 0} resultado(s)`
  );

  const ana = items.find((p) => p.user?.name === 'Dra. Ana Costa');
  const detail = ana ? await req('GET', `/api/psychologists/${ana.id}`, null, pat.token) : null;
  const slots = detail?.json?.availabilities ?? [];
  ok('perfil com 2+ horários livres', slots.length >= 2, `${slots.length} horário(s) — se faltar, rode o seed`);

  section('Conta e privacidade (RF-016, RF-017, RF-021, RF-022)');
  const noTerms = await req('POST', '/api/auth/register', { name: 'Sem Aceite', email: `sem.aceite+${Date.now()}@psiapp.dev`, password: 'senha1234', role: 'PATIENT' });
  ok('cadastro sem aceitar os termos → 400', noTerms.status === 400 && !!noTerms.json?.details?.fieldErrors?.acceptTerms, `status ${noTerms.status}`);
  const forgotA = await req('POST', '/api/auth/forgot-password', { email: 'camila.souza@email.com' });
  const forgotB = await req('POST', '/api/auth/forgot-password', { email: 'nao.existe@psiapp.dev' });
  ok('recuperação de senha responde igual com e sem conta', forgotA.status === 202 && forgotB.status === 202 && forgotA.json?.message === forgotB.json?.message);
  const badReset = await req('POST', '/api/auth/reset-password', { token: 'x'.repeat(43), newPassword: 'novaSenha9' });
  ok('link inventado → 400 LINK_INVALIDO', badReset.status === 400 && badReset.json?.code === 'LINK_INVALIDO', `status ${badReset.status}`);

  const tmpEmail = `conta.teste+${Date.now()}@psiapp.dev`;
  await req('POST', '/api/auth/register', { name: 'Conta Temporária', email: tmpEmail, password: 'senha1234', role: 'PATIENT', acceptTerms: true });
  const tmp = await login(tmpEmail, 'senha1234');
  const acc = await req('GET', '/api/users/me/account', null, tmp.token);
  ok('aceite dos termos registrado no cadastro', acc.json?.consents?.length === 2 && acc.json?.pendingDocuments?.length === 0);
  const edit = await req('PATCH', '/api/users/me', { name: 'Nome Novo', phone: '(62) 99999-0000', emailReminders: false }, tmp.token);
  ok('PATCH /api/users/me', edit.status === 200 && edit.json?.name === 'Nome Novo' && edit.json?.emailReminders === false, `status ${edit.status}`);
  const editWrong = await req('PATCH', '/api/users/me', { bio: 'x' }, tmp.token);
  ok('paciente editando campo de psicólogo → 400', editWrong.status === 400, `status ${editWrong.status}`);
  const delWrong = await req('DELETE', '/api/users/me', { password: 'errada123' }, tmp.token);
  ok('excluir conta com senha errada → 400', delWrong.status === 400, `status ${delWrong.status}`);
  const del = await req('DELETE', '/api/users/me', { password: 'senha1234' }, tmp.token);
  const afterDel = await req('GET', '/api/auth/me', null, tmp.token);
  const loginDel = await login(tmpEmail, 'senha1234');
  ok('excluir conta → 204 e o acesso acaba na hora', del.status === 204 && afterDel.status === 401 && loginDel.res.status === 401, `${del.status}, ${afterDel.status}, ${loginDel.res.status}`);

  section('Clínica (RF-023, RF-024)');
  const stamp = Date.now();
  const clinic = await req('POST', '/api/auth/register-clinic', { clinicName: 'Clínica de Teste', name: 'Gestão Teste', email: `gestao+${stamp}@psiapp.dev`, password: 'senha1234', acceptTerms: true });
  ok('POST /api/auth/register-clinic → 201 ADMIN', clinic.status === 201 && clinic.json?.role === 'ADMIN', `status ${clinic.status}`);
  const adm = await login(`gestao+${stamp}@psiapp.dev`, 'senha1234');
  const invited = `convidada+${stamp}@psiapp.dev`;
  const invite = await req('POST', '/api/tenants/me/invites', { email: invited }, adm.token);
  const inviteToken = invite.json?.link?.split('convite=')[1];
  ok('convite criado com link', invite.status === 201 && !!inviteToken, `status ${invite.status}`);
  const psyBody = { name: 'Convidada Teste', password: 'senha1234', role: 'PSYCHOLOGIST', crp: '09/12345', acceptTerms: true, inviteToken };
  const wrongMail = await req('POST', '/api/auth/register', { ...psyBody, email: `outra+${stamp}@psiapp.dev` });
  ok('convite usado com outro e-mail → 400', wrongMail.status === 400 && wrongMail.json?.code === 'LINK_INVALIDO', `status ${wrongMail.status}`);
  const joined = await req('POST', '/api/auth/register', { ...psyBody, email: invited });
  ok('convidada entra no tenant da clínica', joined.status === 201 && joined.json?.tenantId === clinic.json?.tenantId, `status ${joined.status}`);
  const twice = await req('POST', '/api/auth/register', { ...psyBody, email: invited });
  ok('convite só vale uma vez', twice.status === 400, `status ${twice.status}`);
  const mineClinic = await req('GET', '/api/tenants/me', null, adm.token);
  const prof = mineClinic.json?.professionals?.[0];
  ok('clínica vê só os próprios profissionais', mineClinic.json?.professionals?.length === 1 && prof?.user?.email === invited);
  const off = await req('PATCH', `/api/tenants/me/professionals/${prof?.id}`, { active: false }, adm.token);
  const searchOff = await req('GET', '/api/psychologists', null, adm.token);
  ok('profissional desativado some da busca', off.status === 200 && searchOff.json?.total === 0, `status ${off.status}`);
  const foreign = await req('PATCH', `/api/tenants/me/professionals/${items[0]?.id}`, { active: false }, adm.token);
  ok('desativar profissional de outra clínica → 404', foreign.status === 404, `status ${foreign.status}`);
  const admRecord = await req('GET', '/api/medical-records/patients/qualquer', null, adm.token);
  ok('administração sem acesso a prontuário → 403', admRecord.status === 403, `status ${admRecord.status}`);
  const audit = await req('GET', '/api/audit?action=PROFISSIONAL_DESATIVADO', null, adm.token);
  ok('auditoria filtrada por ação', audit.status === 200 && audit.json?.total === 1, `total ${audit.json?.total}`);
  const csv = await req('GET', '/api/audit/export', null, adm.token);
  ok('auditoria em CSV', csv.status === 200 && String(csv.json).startsWith('data;usuario'), csv.headers.get('content-type') ?? '');
  const auditPat = await req('GET', '/api/audit', null, pat.token);
  ok('paciente na auditoria → 403', auditPat.status === 403, `status ${auditPat.status}`);

  section('Disponibilidade da psicóloga (GET /scheduling/me)');
  const mine = await req('GET', '/api/scheduling/me', null, psy.token);
  ok('GET /api/scheduling/me', mine.status === 200 && Array.isArray(mine.json) && mine.json.length >= 1, `${mine.json?.length ?? 0} horário(s)`);
  const mineAsPatient = await req('GET', '/api/scheduling/me', null, pat.token);
  ok('paciente em /scheduling/me → 403', mineAsPatient.status === 403, `status ${mineAsPatient.status}`);

  const tempTime = `${String(7 + (Date.now() % 12)).padStart(2, '0')}:${Date.now() % 2 ? '30' : '45'}`;
  const tempSlot = await req('POST', '/api/scheduling', { date: localDay(20), time: tempTime, modality: 'ONLINE' }, psy.token);
  ok('POST /api/scheduling → 201', tempSlot.status === 201, `status ${tempSlot.status} ${tempSlot.json?.message ?? ''}`);
  if (tempSlot.json?.id) {
    const edited = await req('PATCH', `/api/scheduling/${tempSlot.json.id}`, { modality: 'PRESENCIAL' }, psy.token);
    ok('PATCH /api/scheduling/:id', edited.status === 200 && edited.json?.modality === 'PRESENCIAL', `status ${edited.status}`);
    const removed = await req('DELETE', `/api/scheduling/${tempSlot.json.id}`, null, psy.token);
    ok('DELETE /api/scheduling/:id', removed.status === 200, `status ${removed.status}`);
  }

  if (slots.length >= 2) {
    const [slotA, slotB] = slots;

    section('Ciclo da consulta');
    const appt = await req('POST', '/api/appointments', { psychologistId: ana.id, availabilityId: slotA.id }, pat.token);
    ok('POST /api/appointments → PENDENTE', appt.status === 201 && appt.json?.status === 'PENDENTE', `status ${appt.status}`);
    const id = appt.json?.id;
    if (id) created.push(id);

    const dup = await req('POST', '/api/appointments', { availabilityId: slotA.id }, pat.token);
    ok('mesmo horário de novo → 409 HORARIO_INDISPONIVEL', dup.status === 409 && dup.json?.code === 'HORARIO_INDISPONIVEL', `status ${dup.status}`);

    const slotView = await req('GET', '/api/scheduling/me', null, psy.token);
    const reservedSlot = (slotView.json ?? []).find((s) => s.id === slotA.id);
    ok(
      '/scheduling/me mostra quem reservou',
      reservedSlot?.isBooked === true && reservedSlot?.appointments?.[0]?.patient?.user?.name === 'Camila Souza',
      reservedSlot?.appointments?.[0]?.status ?? 'sem consulta'
    );

    const patientAccept = await req('PATCH', `/api/appointments/${id}/accept`, null, pat.token);
    ok('paciente aceitando → 403', patientAccept.status === 403, `status ${patientAccept.status}`);

    const accepted = await req('PATCH', `/api/appointments/${id}/accept`, null, psy.token);
    ok('psicóloga aceita → CONFIRMADA', accepted.status === 200 && accepted.json?.status === 'CONFIRMADA', `status ${accepted.status}`);

    const early = await req('PATCH', `/api/appointments/${id}/complete`, null, psy.token);
    ok('desfecho antes do início → 422 TRANSICAO_INVALIDA', early.status === 422 && early.json?.code === 'TRANSICAO_INVALIDA', `status ${early.status}`);

    const notif = await req('GET', '/api/notifications/me', null, pat.token);
    const confirmNotif = Array.isArray(notif.json) ? notif.json.find((n) => n.type === 'APPOINTMENT_CONFIRMED') : null;
    ok('paciente recebeu notificação de confirmação', !!confirmNotif);
    if (confirmNotif) {
      const read = await req('PATCH', `/api/notifications/${confirmNotif.id}/read`, null, pat.token);
      ok('PATCH /api/notifications/:id/read', read.status === 200 && read.json?.read === true, `status ${read.status}`);
      const readOther = await req('PATCH', `/api/notifications/${confirmNotif.id}/read`, null, psy.token);
      ok('notificação de outro usuário → 404', readOther.status === 404, `status ${readOther.status}`);
    }

    section('Mensagens (RNE-020)');
    const contacts = await req('GET', '/api/messages/contacts', null, pat.token);
    const anaContact = (contacts.json ?? []).find((c) => c.name === 'Dra. Ana Costa');
    ok('contatos do paciente incluem a psicóloga', contacts.status === 200 && !!anaContact, `${contacts.json?.length ?? 0} contato(s)`);
    if (anaContact) {
      const sent = await req('POST', '/api/messages', { recipientId: anaContact.id, subject: 'Teste etapa 2', body: 'Mensagem do teste de integração.' }, pat.token);
      ok('POST /api/messages → 201', sent.status === 201 && sent.json?.sender?.name === 'Camila Souza', `status ${sent.status}`);
      const inbox = await req('GET', '/api/messages', null, psy.token);
      const received = (inbox.json ?? []).find((m) => m.id === sent.json?.id);
      ok('psicóloga recebe com o nome de quem enviou', received?.sender?.name === 'Camila Souza');
      const markMsg = await req('PATCH', `/api/messages/${sent.json?.id}/read`, null, psy.token);
      ok('PATCH /api/messages/:id/read', markMsg.status === 200, `status ${markMsg.status}`);
      const psyNotifs = await req('GET', '/api/notifications', null, psy.token);
      ok('psicóloga notificada da nova mensagem', (psyNotifs.json ?? []).some((n) => n.type === 'NEW_MESSAGE'));
      const sentBox = await req('GET', '/api/messages/sent', null, pat.token);
      ok('GET /api/messages/sent', (sentBox.json ?? []).some((m) => m.id === sent.json?.id));
    }

    section('Reagendamento (RNE-016)');
    const resch = await req('POST', `/api/appointments/${id}/reschedule`, { availabilityId: slotB.id }, pat.token);
    ok('POST /reschedule → nova PENDENTE ligada à original', resch.status === 201 && resch.json?.originAppointmentId === id, `status ${resch.status}`);
    const newId = resch.json?.id;
    if (newId) created.push(newId);
    const resch2 = await req('POST', `/api/appointments/${id}/reschedule`, { availabilityId: slotB.id }, pat.token);
    ok('segundo pedido → 409', resch2.status === 409, `status ${resch2.status} ${resch2.json?.code ?? ''}`);
    if (newId) {
      const acceptNew = await req('PATCH', `/api/appointments/${newId}/accept`, null, psy.token);
      ok('psicóloga aceita o novo horário', acceptNew.status === 200 && acceptNew.json?.status === 'CONFIRMADA', `status ${acceptNew.status}`);
      const mineNow = await req('GET', '/api/appointments/me', null, pat.token);
      const original = (mineNow.json ?? []).find((a) => a.id === id);
      ok('consulta original → REAGENDADA', original?.status === 'REAGENDADA', original?.status);
      const detailAfter = await req('GET', `/api/psychologists/${ana.id}`, null, pat.token);
      ok('horário original volta a ficar livre', (detailAfter.json?.availabilities ?? []).some((s) => s.id === slotA.id));
    }

    section('Histórico, indicadores e vínculo');
    const hist = await req('GET', '/api/appointments/history?status=REAGENDADA&pageSize=5', null, pat.token);
    ok('GET /api/appointments/history filtra e pagina', hist.status === 200 && hist.json.items.some((a) => a.id === id) && hist.json.pageSize === 5, `total ${hist.json?.total}`);
    const dash = await req('GET', '/api/dashboard/psychologist', null, psy.token);
    ok('GET /api/dashboard/psychologist', dash.status === 200 && dash.json?.indicators?.periodDays === 30, `status ${dash.status}`);
    const dashPat = await req('GET', '/api/dashboard/psychologist', null, pat.token);
    ok('paciente no painel do psicólogo → 403', dashPat.status === 403, `status ${dashPat.status}`);
    const endBusy = await req('PATCH', `/api/therapeutic-bonds/psychologists/${ana.id}/end`, {}, pat.token);
    ok('encerrar vínculo com consulta futura → 409', endBusy.status === 409, `status ${endBusy.status} ${endBusy.json?.code ?? ''}`);
    const access = await req('POST', '/api/users/me/record-requests', { psychologistId: ana.id }, pat.token);
    ok('paciente pede acesso ao prontuário → 201', access.status === 201, `status ${access.status}`);
    if (access.json?.id) {
      const done = await req('PATCH', `/api/users/me/record-requests/${access.json.id}/answer`, null, psy.token);
      ok('psicóloga marca o pedido como atendido', done.status === 200, `status ${done.status}`);
    }

    section('Limpeza');
    for (const apptId of created) {
      const c = await req('PATCH', `/api/appointments/${apptId}/cancel`, { reason: 'Teste de integração' }, pat.token);
      if (c.status === 200) console.log(`  consulta ${apptId} cancelada`);
    }
    const again = await req('POST', '/api/appointments', { availabilityId: slotB.id }, pat.token);
    ok('horário volta a ficar disponível após cancelamento', again.status === 201, `status ${again.status}`);
    if (again.json?.id) {
      await req('PATCH', `/api/appointments/${again.json.id}/cancel`, null, pat.token);
    }
  }
} catch (e) {
  console.error('Falha de conexão — o backend está rodando em', base, '?');
  console.error(e.message);
  process.exit(1);
}

const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed}/${results.length} testes de integração OK`);
process.exit(failed ? 1 : 0);

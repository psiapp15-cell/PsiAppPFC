// Carga e concorrência pela API HTTP (RNF-002 e RNE-003). Dura cerca de um minuto.
// Uso: API_BASE=http://localhost:3333 node scripts/teste-de-carga.mjs
// Grava muitos dados: use SÓ em banco local ou de desenvolvimento descartável.
// Suba a API com RATE_LIMIT_PER_MINUTE=10000 e AUTH_RATE_LIMIT_PER_MINUTE=1000.
import os from 'node:os';

const base = process.env.API_BASE ?? 'http://localhost:3333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(method, path, body, token) {
  const t = performance.now();
  try {
    const res = await fetch(`${base}/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const text = await res.text();
    return { status: res.status, ms: performance.now() - t, json: text ? JSON.parse(text) : null };
  } catch (e) {
    return { status: e.name, ms: performance.now() - t, json: null };
  }
}

/** Taxa constante: cada requisição sai na hora marcada, mesmo com respostas atrasadas. */
async function load(name, rps, seconds, request) {
  const results = await Promise.all(
    Array.from({ length: rps * seconds }, async (_, i) => {
      await sleep((i * 1000) / rps);
      return request(i);
    })
  );
  const ok = results.filter((r) => r.status === 200 || r.status === 201).map((r) => r.ms).sort((a, b) => a - b);
  const p = (q) => (ok.length ? Number(ok[Math.ceil(ok.length * q) - 1].toFixed(1)) : null);
  const row = { cenario: name, reqPorSegundo: rps, total: results.length, sucesso: ok.length, p50: p(0.5), p95: p(0.95), p99: p(0.99) };
  console.log(JSON.stringify(row));
  return row;
}

const stamp = Date.now();
const password = 'senha1234';
async function account(body) {
  const email = `carga.${body.role.toLowerCase()}+${stamp}-${Math.random().toString(36).slice(2)}@psiapp.dev`;
  await call('POST', '/auth/register', { ...body, email, password, acceptTerms: true });
  const { json } = await call('POST', '/auth/login', { email, password });
  return { email, token: json.accessToken };
}

const psychologist = await account({ name: 'Psicólogo Carga', role: 'PSYCHOLOGIST', crp: '09/12345' });
const patient = await account({ name: 'Paciente Carga', role: 'PATIENT' });
const rivals = await Promise.all(Array.from({ length: 10 }, (_, i) => account({ name: `Paciente ${i}`, role: 'PATIENT' })));

// 57 dias x 15 horários: 750 para a carga e 50 para a disputa.
const slots = [];
for (let day = 2; day < 59 && slots.length < 800; day += 1) {
  const date = new Date(stamp + day * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const created = await Promise.all(
    Array.from({ length: 15 }, (_, h) =>
      call('POST', '/scheduling', { date, time: `${String(7 + h).padStart(2, '0')}:00`, modality: 'ONLINE' }, psychologist.token)
    )
  );
  slots.push(...created.filter((r) => r.status === 201).map((r) => r.json.id));
}
console.log(`${slots.length} horários criados; ${os.cpus()[0].model.trim()}, Node ${process.version}`);

await load('busca', 50, 15, () => call('GET', '/psychologists?specialty=Ansiedade', null, patient.token));
await load('agendamento', 50, 15, (i) => call('POST', '/appointments', { availabilityId: slots[i] }, patient.token));
await load('login', 5, 6, () => call('POST', '/auth/login', { email: patient.email, password }));
await load('login', 10, 6, () => call('POST', '/auth/login', { email: patient.email, password }));

let exact = 0;
const contested = slots.slice(750, 800);
for (const id of contested) {
  const r = await Promise.all(rivals.map((p) => call('POST', '/appointments', { availabilityId: id }, p.token)));
  if (r.filter((x) => x.status === 201).length === 1 && r.filter((x) => x.status === 409).length === 9) exact += 1;
}
console.log(JSON.stringify({ cenario: 'disputa do mesmo horário (10 pacientes)', rodadas: contested.length, umaSoReserva: exact }));
process.exit(exact === contested.length ? 0 : 1);

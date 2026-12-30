// Torneo en formato suizo: 10 jugadores (4 rondas + Top 4) y 5 jugadores (pase automático, sin fase final).
import { APP, OWNER, chromium, expect, getJson, legalTeam, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
const prof = (u, n) => put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + n) });
await prof(C, 0);
const P = [];
for (let i = 1; i <= 10; i++) {
  const u = await mkUser(`P${String(i).padStart(2, '0')}`, `uid-p${i}`);
  await prof(u, i);
  P.push(u);
}
const entry = (u, i) => ({ uid: u.uid, name: u.name, trainerCode: String(100000000000 + i + 1), teamId: 't' + i, teamName: 'Equipo ' + u.name, leagueId: 'all-1500', members: legalTeam(i * 7), at: 1 });
const register = async (tid, users) => {
  for (const [i, u] of users.entries()) {
    await put(u, `tournaments/${tid}/players/${u.uid}`, { uid: u.uid, name: u.name, at: 1 });
    await put(u, `tournaments/${tid}/entries/${u.uid}`, entry(u, i));
  }
};

// --- utilidades para leer y resolver combates con la sesión del coach (REST)
const fv = (f) => (f === undefined ? undefined : f.stringValue ?? (f.integerValue !== undefined ? Number(f.integerValue) : f.booleanValue ?? (f.nullValue !== undefined ? null : undefined)));
async function matchesOf(tid) {
  const j = await getJson(C, `tournaments/${tid}/matches?pageSize=200`);
  return (j.documents ?? []).map((d) => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, fv(v)])) }));
}
/** Lee los combates de una ronda esperando (hasta 8 s) a que el emulador los devuelva todos. */
async function roundOf(tid, round, want) {
  for (let i = 0; i < 40; i++) {
    const ms = (await matchesOf(tid)).filter((m) => m.round === round);
    if (ms.length >= want) return ms;
    await new Promise((r) => setTimeout(r, 200));
  }
  return (await matchesOf(tid)).filter((m) => m.round === round);
}
const RF = ['winner', 'score', 'reportedBy', 'reportedAt'];
async function resolve(tid, round, stage, pick = (m) => m.a) {
  const ms = (await matchesOf(tid)).filter((m) => m.round === round && m.stage === stage && !m.bye && !m.winner);
  for (const m of ms) await put(C, `tournaments/${tid}/matches/${m.id}`, { winner: pick(m), score: '2-0', reportedBy: C.uid, reportedAt: 2 }, RF);
  return ms.length;
}

console.log('--- reglas del formato suizo');
await put(C, 'tournaments/trules', { name: 'Reglas', leagueId: 'all-1500', status: 'inscripcion', format: 'suizo', createdBy: C.uid, createdAt: 1 });
expect('alumno NO cambia las rondas del torneo', await put(P[0], 'tournaments/trules', { swiss: { rounds: 1, cut: 0 } }, ['swiss']), 403);
expect('coach sí configura rondas y fase final', await put(C, 'tournaments/trules', { swiss: { rounds: 4, cut: 4 } }, ['swiss']), 200);
expect('alumno NO crea un combate (ni un pase)', await put(P[0], 'tournaments/trules/matches/m1', { round: 1, stage: 'suizo', a: P[0].uid, b: '', aName: 'P01', bName: 'Pase', winner: P[0].uid, bye: true, score: '', createdAt: 1 }), 403);

console.log('--- interfaz: torneo de 10 jugadores');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
let url, tid;
const names = (ms) => ms.flatMap((m) => [m.aName, m.bName]).filter((n) => n && n !== 'Pase');

await step('coach crea el torneo en formato suizo (viene por defecto)', async () => {
  await pc.goto(APP + '/torneos');
  await pc.getByRole('button', { name: '+ Nuevo torneo' }).click();
  await pc.getByPlaceholder(/Nombre/).fill('Copa suiza');
  if ((await pc.getByLabel('Formato del torneo').inputValue()) !== 'suizo') throw new Error('el formato por defecto no es suizo');
  await pc.getByText(/4 rondas con 9 a 16/).waitFor({ timeout: 3000 });
  await pc.getByRole('button', { name: 'Crear', exact: true }).click();
  await pc.waitForURL(/\/torneos\/[^/]+$/, { timeout: 8000 });
  await pc.getByRole('heading', { name: 'Copa suiza' }).waitFor({ timeout: 8000 });
  url = pc.url();
  tid = url.split('/').pop();
}, pc);
await register(tid, P);
await step('antes de iniciar se explica el formato con el número de inscritos', async () => {
  await pc.reload();
  await pc.getByText(/Con 10 inscritos serían/).waitFor({ timeout: 10000 });
  await pc.getByText(/4 rondas suizas/).first().waitFor({ timeout: 3000 });
  await pc.getByText(/Top 4/).first().waitFor({ timeout: 3000 });
}, pc);
await step('coach inicia: vienen 4 rondas y Top 4 recomendados', async () => {
  await pc.getByRole('button', { name: '▶ Iniciar torneo' }).click();
  await pc.getByText('Siguiente paso').waitFor({ timeout: 10000 });
  if ((await pc.getByLabel('Rondas suizas').inputValue()) !== '4') throw new Error('rondas: ' + (await pc.getByLabel('Rondas suizas').inputValue()));
  if ((await pc.getByLabel('Fase final').inputValue()) !== '4') throw new Error('fase final: ' + (await pc.getByLabel('Fase final').inputValue()));
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-start.png', fullPage: true });
}, pc);

const allPairs = new Set();
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
await step('ronda 1: 5 combates al azar, los 10 juegan una vez', async () => {
  await pc.getByRole('button', { name: '▶ Generar ronda 1' }).click();
  await pc.locator('.match').nth(4).waitFor({ timeout: 10000 });
  const ms = await roundOf(tid, 1, 5);
  if (ms.length !== 5 || ms.some((m) => m.bye)) throw new Error('combates: ' + ms.length);
  const n = names(ms);
  if (new Set(n).size !== 10) throw new Error('jugadores: ' + n.join(','));
  for (const m of ms) allPairs.add(key(m.a, m.b));
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-round1.png', fullPage: true });
}, pc);
await step('un jugador ve "Tu combate" con el código de su rival y reporta su victoria', async () => {
  const ms = (await matchesOf(tid)).filter((m) => m.round === 1);
  const mine = ms.find((m) => m.a === P[0].uid || m.b === P[0].uid);
  const rival = mine.a === P[0].uid ? mine.bName : mine.aName;
  const pp = await openAs(browser, P[0], errs);
  await pp.goto(url);
  await pp.getByText('Tu combate').waitFor({ timeout: 10000 });
  await pp.getByText(rival, { exact: false }).first().waitFor({ timeout: 5000 });
  await pp.locator('.mybattle .copycode').waitFor({ timeout: 8000 });
  await pp.getByRole('button', { name: 'Ganó P01' }).click();
  await pp.locator('.side.won', { hasText: 'P01' }).waitFor({ timeout: 8000 });
  // Con la caché del dispositivo el resultado se muestra al instante; esperamos a que llegue al servidor antes de cerrar.
  for (let i = 0; i < 40 && !(await matchesOf(tid)).some((m) => m.round === 1 && m.winner); i++) await new Promise((r) => setTimeout(r, 250));
  await pp.context().close();
}, pc);
await step('el coach ve que faltan 4 y no puede generar la ronda 2 todavía', async () => {
  await pc.getByText(/Faltan resultados de/).waitFor({ timeout: 8000 });
  await pc.getByText(/Faltan resultados de\s*4\s*combates/).waitFor({ timeout: 15000 });
  if (await pc.getByRole('button', { name: '▶ Generar ronda 2' }).count()) throw new Error('permite generar la ronda 2 con combates pendientes');
}, pc);

for (const round of [1, 2, 3, 4]) {
  await resolve(tid, round, 'suizo', (m) => (m.a < m.b ? m.a : m.b)); // gana el de menor uid: resultados deterministas
  if (round < 4) {
    await step(`ronda ${round + 1}: se empareja por puntos y nadie repite rival`, async () => {
      await pc.getByRole('button', { name: `▶ Generar ronda ${round + 1}` }).click();
      await pc.waitForFunction((r) => [...document.querySelectorAll('h3')].some((h) => h.textContent.startsWith(`Ronda ${r}`)), round + 1, { timeout: 10000 });
      const ms = await roundOf(tid, round + 1, 5);
      const all = await matchesOf(tid);
      if (ms.length !== 5) throw new Error('combates: ' + ms.length);
      const pts = new Map(P.map((u) => [u.uid, 0]));
      for (const m of all.filter((x) => x.round <= round && x.winner)) pts.set(m.winner, pts.get(m.winner) + 3);
      for (const m of ms) {
        if (allPairs.has(key(m.a, m.b))) throw new Error(`rival repetido: ${m.aName} vs ${m.bName}`);
        allPairs.add(key(m.a, m.b));
        if (Math.abs(pts.get(m.a) - pts.get(m.b)) > 3) throw new Error(`${m.aName} (${pts.get(m.a)}) vs ${m.bName} (${pts.get(m.b)})`);
      }
    }, pc);
  }
}
await step('tras la ronda 4: tabla con desempates y línea del Top 4', async () => {
  await pc.getByRole('button', { name: /▶ Generar fase final \(Top 4\)/ }).waitFor({ timeout: 10000 });
  const rows = await pc.locator('.swiss-table tbody tr').count();
  if (rows !== 10) throw new Error('filas: ' + rows);
  if ((await pc.locator('.swiss-table tr.cutline').count()) !== 1) throw new Error('sin línea de corte');
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-standings.png', fullPage: true });
}, pc);
// La pantalla se actualiza al instante (caché del dispositivo); el servidor tarda un instante más.
async function waitFinal(round, n) {
  let r = [];
  for (let i = 0; i < 40; i++) {
    r = (await matchesOf(tid)).filter((m) => m.stage === 'final' && m.round === round);
    if (r.length >= n) break;
    await new Promise((x) => setTimeout(x, 250));
  }
  return r;
}
let top4;
await step('fase final: 1.º contra 4.º y 2.º contra 3.º', async () => {
  top4 = (await pc.locator('.swiss-table tbody tr').allInnerTexts()).slice(0, 4).map((r) => r.split('\t')[1].trim());
  await pc.getByRole('button', { name: /▶ Generar fase final \(Top 4\)/ }).click();
  await pc.locator('h3', { hasText: 'Semifinal' }).waitFor({ timeout: 10000 });
  const semis = await waitFinal(5, 2);
  if (semis.length !== 2) throw new Error('semifinales: ' + semis.length);
  const byName = (m) => [m.aName, m.bName].sort().join(' vs ');
  const expected = [[top4[0], top4[3]].sort().join(' vs '), [top4[1], top4[2]].sort().join(' vs ')];
  if (byName(semis.find((m) => m.slot === 0)) !== expected[0] || byName(semis.find((m) => m.slot === 1)) !== expected[1]) throw new Error(`semis ${semis.map(byName)} vs esperado ${expected} (top4 ${top4})`);
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-semis.png', fullPage: true });
}, pc);
await step('semifinales resueltas → final entre los dos ganadores; campeón', async () => {
  await resolve(tid, 5, 'final', (m) => m.a); // gana el mejor sembrado
  await pc.getByRole('button', { name: '▶ Generar Final' }).click();
  await pc.locator('h3', { hasText: /^Final/ }).waitFor({ timeout: 10000 });
  const fin = await waitFinal(6, 1);
  if (fin.length !== 1) throw new Error('finales: ' + fin.length);
  if (![fin[0].aName, fin[0].bName].includes(top4[0]) || ![fin[0].aName, fin[0].bName].includes(top4[1])) throw new Error(`la final es ${fin[0].aName} vs ${fin[0].bName}, esperaba ${top4[0]} y ${top4[1]}`);
  await pc.locator('.match', { has: pc.getByText(top4[0]) }).filter({ hasText: top4[1] }).getByRole('button', { name: `Ganó ${top4[0]}` }).click();
  await pc.locator('.winner-banner', { hasText: 'Campeón' }).waitFor({ timeout: 10000 });
  if (!(await pc.locator('.winner-banner').innerText()).includes(top4[0])) throw new Error('campeón equivocado');
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-champion.png', fullPage: true });
}, pc);
await step('el coach puede terminar el torneo', async () => {
  await pc.getByRole('button', { name: '🏁 Terminar' }).click();
  await pc.getByText('Terminado').first().waitFor({ timeout: 8000 });
}, pc);

console.log('--- interfaz: torneo de 5 jugadores (pase automático, sin fase final)');
await put(C, 'tournaments/t5', { name: 'Copa chica', leagueId: 'all-1500', status: 'inscripcion', format: 'suizo', createdBy: C.uid, createdAt: 2 });
await register('t5', P.slice(0, 5));
const u5 = APP + '/torneos/t5';
await step('con 5: 3 rondas y sin fase final recomendadas', async () => {
  await pc.goto(u5);
  await pc.getByRole('button', { name: '▶ Iniciar torneo' }).click();
  await pc.getByText('Siguiente paso').waitFor({ timeout: 10000 });
  if ((await pc.getByLabel('Rondas suizas').inputValue()) !== '3') throw new Error('rondas');
  if ((await pc.getByLabel('Fase final').inputValue()) !== '0') throw new Error('fase final');
  await pc.getByLabel('Rondas suizas').fill('4');
  await pc.getByRole('button', { name: 'Guardar', exact: true }).click();
  await pc.getByText('✅ Guardado').waitFor({ timeout: 5000 });
  await pc.getByLabel('Rondas suizas').fill('3');
  await pc.getByRole('button', { name: 'Guardar', exact: true }).click();
  await pc.getByText('✅ Guardado').waitFor({ timeout: 5000 });
}, pc);
const byes = new Set();
for (const round of [1, 2, 3]) {
  await step(`5 jugadores, ronda ${round}: un pase, a alguien que no lo haya tenido`, async () => {
    if (round > 1) await resolve('t5', round - 1, 'suizo', (m) => (m.a < m.b ? m.a : m.b));
    await pc.getByRole('button', { name: `▶ Generar ronda ${round}` }).click();
    await pc.locator('.match', { hasText: 'pase automático' }).first().waitFor({ timeout: 10000 });
    const ms = await roundOf('t5', round, 3);
    const bye = ms.filter((m) => m.bye);
    if (bye.length !== 1 || ms.length !== 3) throw new Error(`combates ${ms.length}, pases ${bye.length}`);
    if (byes.has(bye[0].a)) throw new Error('segundo pase para ' + bye[0].aName);
    byes.add(bye[0].a);
  }, pc);
}
await step('tras la ronda 3 gana el primero de la tabla (sin fase final)', async () => {
  await resolve('t5', 3, 'suizo', (m) => (m.a < m.b ? m.a : m.b));
  await pc.locator('.winner-banner', { hasText: 'Campeón' }).waitFor({ timeout: 10000 });
  await pc.locator('.swiss-table td', { hasText: '🛋️' }).first().waitFor({ timeout: 5000 });
  await pc.screenshot({ path: 'tests/e2e/shots/swiss-5players.png', fullPage: true });
}, pc);
await step('no se puede reabrir la inscripción con combates armados', async () => {
  if (await pc.getByRole('button', { name: 'Reabrir inscripción' }).count()) throw new Error('permite reabrir');
}, pc);

console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 8) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

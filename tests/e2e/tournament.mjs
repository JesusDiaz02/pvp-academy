// Privacidad de equipos, torneos y reglas de Play! Pokémon (reglas de Firestore + interfaz).
// Uso: ver tests/e2e/README.md
import { APP, OWNER, bySpecies, chromium, del, expect, get, legalTeam, mkUser, openAs, put, queryTeams, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
const codes = { [C.uid]: '111111111111', [A.uid]: '222222222222', [B.uid]: '333333333333', [X.uid]: '444444444444' };
for (const u of [C, A, B, X]) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: codes[u.uid] });

const team = (u, id, members, leagueId = 'all-1500') => ({ id, ownerId: u.uid, ownerName: u.name, name: 'Equipo de ' + u.name, leagueId, members, notes: '', updatedAt: Date.now() });
const dupTeam = [...legalTeam(0, 4), bySpecies('quagsire'), bySpecies('quagsire_shadow')];
await put(A, 'teams/ta', team(A, 'ta', legalTeam(0)));
await put(A, 'teams/tdup', { ...team(A, 'tdup', dupTeam), name: 'Equipo repetido' });
await put(B, 'teams/tb', team(B, 'tb', legalTeam(10)));
await put(X, 'teams/tx', team(X, 'tx', legalTeam(20), 'all-2500'));

console.log('--- privacidad de equipos');
expect('alumna lee su equipo', await get(A, 'teams/ta'), 200);
expect('alumna NO lee equipo ajeno', await get(A, 'teams/tb'), 403);
expect('alumna NO lista todos los equipos', await queryTeams(A), 403);
expect('alumna lista los suyos', await queryTeams(A, A.uid), 200);
expect('coach lista todos', await queryTeams(C), 200);
expect('coach lee equipo ajeno', await get(C, 'teams/tb'), 200);

console.log('--- torneo: creación e inscripción');
const T = 'tournaments/t1';
expect('alumna NO crea torneo', await put(A, 'tournaments/tA', { name: 'x', leagueId: 'all-1500', status: 'inscripcion', createdBy: A.uid, createdAt: 1 }), 403);
expect('coach crea torneo', await put(C, T, { name: 'Torneo prueba', leagueId: 'all-1500', status: 'inscripcion', createdBy: C.uid, createdAt: 1 }), 200);
expect('coach NO crea torneo ya iniciado', await put(C, 'tournaments/t2', { name: 'x', leagueId: 'all-1500', status: 'en_curso', createdBy: C.uid, createdAt: 1 }), 403);
const entry = (u, members, leagueId = 'all-1500') => ({ uid: u.uid, name: u.name, trainerCode: codes[u.uid], teamId: 't', teamName: 'E', leagueId, members, at: 1 });
expect('equipo de 2 → rechazado', await put(A, T + '/entries/' + A.uid, entry(A, legalTeam(0, 2))), 403);
expect('equipo de 7 → rechazado', await put(A, T + '/entries/' + A.uid, entry(A, [...legalTeam(0), legalTeam(30, 1)[0]])), 403);
expect('equipo de otra liga → rechazado', await put(A, T + '/entries/' + A.uid, entry(A, legalTeam(0), 'all-2500')), 403);
expect('código de entrenador inválido → rechazado', await put(A, T + '/entries/' + A.uid, { ...entry(A, legalTeam(0)), trainerCode: '123' }), 403);
expect('NO inscribir a nombre de otro', await put(A, T + '/entries/' + B.uid, entry(B, legalTeam(10))), 403);
expect('equipo de 3 → permitido', await put(A, T + '/entries/' + A.uid, entry(A, legalTeam(0, 3))), 200);
expect('alumna se inscribe (jugador)', await put(A, T + '/players/' + A.uid, { uid: A.uid, name: A.name, at: 1 }), 200);
expect('alumna cambia a equipo de 6', await put(A, T + '/entries/' + A.uid, entry(A, legalTeam(0))), 200);
await put(B, T + '/players/' + B.uid, { uid: B.uid, name: B.name, at: 1 });
await put(B, T + '/entries/' + B.uid, entry(B, legalTeam(10)));
expect('en inscripción: ve su inscrito', await get(A, T + '/entries/' + A.uid), 200);
expect('en inscripción: NO ve el de Beto', await get(A, T + '/entries/' + B.uid), 403);
expect('en inscripción: todos ven quién se inscribió', await get(X, T + '/players/' + A.uid), 200);
expect('coach ve los inscritos', await get(C, T + '/entries/' + B.uid), 200);
expect('alumna NO inicia el torneo', await put(A, T, { status: 'en_curso' }, ['status']), 403);

console.log('--- torneo iniciado');
expect('coach inicia', await put(C, T, { status: 'en_curso' }, ['status']), 200);
expect('participante ve equipo de otro', await get(A, T + '/entries/' + B.uid), 200);
expect('NO participante no ve equipos', await get(X, T + '/entries/' + B.uid), 403);
expect('NO participante sigue sin ver el equipo original', await get(X, 'teams/tb'), 403);
expect('ya no se puede inscribir', await put(X, T + '/players/' + X.uid, { uid: X.uid, name: X.name, at: 1 }), 403);
expect('ya no se puede cambiar el equipo', await put(A, T + '/entries/' + A.uid, entry(A, legalTeam(1))), 403);
expect('ya no se puede retirar solo', await del(A, T + '/players/' + A.uid), 403);

console.log('--- combates (resultado definitivo, como en Play! Pokémon)');
const M = T + '/matches/m1';
const match = { round: 1, a: A.uid, b: B.uid, aName: 'Ana', bName: 'Beto', winner: null, score: '', createdAt: 1 };
const RF = ['winner', 'score', 'reportedBy', 'reportedAt'];
const rep = (u, winner, extra = {}) => put(u, M, { winner, score: '2-1', reportedBy: u.uid, reportedAt: 2, ...extra }, [...RF, ...Object.keys(extra)]);
expect('alumna NO crea combate', await put(A, T + '/matches/mA', match), 403);
expect('coach crea combate', await put(C, M, match), 200);
expect('ajeno NO reporta', await rep(X, A.uid), 403);
expect('jugadora NO pone de ganador a un tercero', await rep(A, X.uid), 403);
expect('jugadora NO cambia la ronda', await rep(A, B.uid, { round: 5 }), 403);
expect('jugadora NO firma como otro', await put(A, M, { winner: B.uid, score: '2-0', reportedBy: B.uid, reportedAt: 2 }, RF), 403);
expect('jugadora reporta que ganó Beto', await rep(A, B.uid), 200);
expect('definitivo: Beto NO lo deshace', await rep(B, null), 403);
expect('definitivo: Beto NO lo cambia', await rep(B, A.uid), 403);
expect('coach lo corrige', await put(C, M, { winner: A.uid, score: '2-1', reportedBy: C.uid, reportedAt: 3 }, RF), 200);

console.log('--- terminado');
expect('coach termina', await put(C, T, { status: 'terminado' }, ['status']), 200);
expect('coach sí puede corregir', await put(C, M, { winner: B.uid, score: '3-2', reportedBy: C.uid, reportedAt: 4 }, RF), 200);
expect('participante sigue viendo equipos al terminar', await get(A, T + '/entries/' + B.uid), 200);
expect('alumna NO borra el torneo', await del(A, T), 403);
for (const c of ['players', 'entries', 'matches']) for (const id of [A.uid, B.uid, 'm1']) await del('owner', `${T}/${c}/${id}`);
await del('owner', T);

console.log('--- interfaz');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
const pb = await openAs(browser, B, errs);
const px = await openAs(browser, X, errs);
let tUrl;
await step('alumna: sin pestaña "Del grupo"', async () => {
  await pa.goto(APP + '/equipos');
  await pa.getByText('Equipo de Ana').first().waitFor({ timeout: 8000 });
  if (await pa.locator('.tabs').count()) throw new Error('ve pestañas');
  if (await pa.getByText('Equipo de Beto').count()) throw new Error('ve el equipo de Beto');
}, pa);
await step('coach: ve "Del grupo" con todos', async () => {
  await pc.goto(APP + '/equipos');
  await pc.getByRole('button', { name: 'Del grupo' }).click();
  await pc.getByText('Equipo de Beto').waitFor({ timeout: 8000 });
}, pc);
await step('editor: marca Pokédex repetida (Quagsire normal + oscuro)', async () => {
  await pa.goto(APP + '/equipos/tdup');
  await pa.getByText('No cumple el reglamento').waitFor({ timeout: 10000 });
  const t = await pa.locator('.rules-bad').innerText();
  if (!t.includes('Pokédex #195 repetido')) throw new Error(t);
  await pa.screenshot({ path: 'tests/e2e/shots/rules-bad.png', fullPage: true });
  await pa.goto(APP + '/equipos/ta');
  await pa.getByText('Cumple el reglamento').waitFor({ timeout: 10000 });
}, pa);
await step('editor: solo un mejor compañero', async () => {
  const boxes = pa.getByRole('checkbox', { name: /Mejor compañero/ });
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await pa.getByText('Solo un Pokémon puede tener el potenciador').waitFor({ timeout: 5000 });
  await boxes.nth(1).uncheck();
  await pa.getByText('Cumple el reglamento').waitFor({ timeout: 5000 });
  await pa.getByRole('button', { name: 'Guardar' }).click();
  await pa.getByText('✅ Guardado').waitFor({ timeout: 8000 });
}, pa);
await step('coach crea torneo', async () => {
  await pc.getByRole('link', { name: /Torneos/ }).click();
  await pc.getByRole('button', { name: '+ Nuevo torneo' }).click();
  await pc.getByPlaceholder(/Nombre/).fill('Copa Diciembre');
  await pc.getByLabel('Formato del torneo').selectOption('manual'); // este recorrido prueba el modo manual
  await pc.getByRole('button', { name: 'Crear' }).click();
  await pc.waitForURL(/\/torneos\/[^/]+$/, { timeout: 8000 });
  await pc.getByText('Inscripción abierta').waitFor({ timeout: 8000 });
  tUrl = pc.url();
}, pc);
await step('alumna se inscribe (no se le ofrece el equipo que no cumple)', async () => {
  await pa.goto(tUrl);
  await pa.locator('select option', { hasText: 'Equipo de Ana' }).waitFor({ state: 'attached', timeout: 10000 });
  const opts = await pa.locator('select option').allInnerTexts();
  if (opts.some((o) => o.includes('repetido')) || opts.length !== 2) throw new Error('opciones: ' + opts.join('|'));
  await pa.locator('select').selectOption({ label: 'Equipo de Ana' });
  await pa.getByRole('button', { name: 'Inscribirme' }).click();
  await pa.getByText('Tu equipo inscrito').waitFor({ timeout: 8000 });
}, pa);
await step('Beto se inscribe', async () => {
  await pb.goto(tUrl);
  await pb.locator('select option', { hasText: 'Equipo de Beto' }).waitFor({ state: 'attached', timeout: 10000 });
  await pb.locator('select').selectOption({ label: 'Equipo de Beto' });
  await pb.getByRole('button', { name: 'Inscribirme' }).click();
  await pb.getByText('Tu equipo inscrito').waitFor({ timeout: 8000 });
}, pb);
await step('Xavi (equipo de otra liga) ve el aviso', async () => {
  await px.goto(tUrl);
  await px.getByText(/que cumpla el reglamento/).waitFor({ timeout: 8000 });
}, px);
await step('antes de iniciar: Ana NO ve el equipo de Beto', async () => {
  await pa.getByText('Participantes (2)').waitFor({ timeout: 8000 });
  const d = pa.locator('details.participant', { hasText: 'Beto' });
  await d.locator('summary').click();
  await d.getByText('Equipo oculto').waitFor({ timeout: 4000 });
}, pa);
await step('coach inicia el torneo', async () => {
  await pc.reload();
  await pc.getByRole('button', { name: '▶ Iniciar torneo' }).click();
  await pc.getByText('En curso').first().waitFor({ timeout: 8000 });
}, pc);
await step('al iniciar: Ana ve el equipo y el código de Beto (en vivo)', async () => {
  const d = pa.locator('details.participant', { hasText: 'Beto' });
  await d.locator('.entrymon').first().waitFor({ timeout: 10000 });
  if (!(await d.innerText()).includes('3333 3333 3333')) throw new Error('no se ve el código de Beto');
}, pa);
await step('al iniciar: Xavi (no participa) no ve equipos', async () => {
  await px.reload();
  await px.getByText('Solo los participantes ven').waitFor({ timeout: 8000 });
}, px);
await step('coach agrega combate Ronda 1', async () => {
  const f = pc.locator('form.addmatch');
  await f.locator('select').nth(0).selectOption({ label: 'Ana' });
  await f.locator('select').nth(1).selectOption({ label: 'Beto' });
  await f.getByRole('button', { name: 'Agregar' }).click();
  await pc.getByText('Ronda 1').waitFor({ timeout: 8000 });
}, pc);
await step('Beto reporta que ganó Ana 2-1 y ya no puede cambiarlo', async () => {
  await pb.getByText('Ronda 1').waitFor({ timeout: 8000 });
  await pb.locator('.match select').selectOption('2-1');
  await pb.getByRole('button', { name: 'Ganó Ana' }).click();
  await pb.locator('.side.won', { hasText: 'Ana' }).waitFor({ timeout: 8000 });
  await pb.getByText('Resultado registrado').waitFor({ timeout: 5000 });
  if (await pb.getByRole('button', { name: 'Corregir resultado' }).count()) throw new Error('el jugador puede corregir');
}, pb);
await step('Ana ve la tabla en vivo', async () => {
  await pa.locator('.swiss-table').waitFor({ timeout: 8000 });
  const rows = (await pa.locator('.swiss-table tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim());
  // desempates oficiales (%Riv y %RR), no diferencia de juegos
  if (!/^1 Ana 1-0 3 25% 100%$/.test(rows[0]) || !/^2 Beto 0-1 0 100% 25%$/.test(rows[1])) throw new Error(rows.join(' | '));
  await pa.screenshot({ path: 'tests/e2e/shots/match-standings.png', fullPage: true });
}, pa);
await step('coach corrige a 3-2 (al mejor de 5)', async () => {
  await pc.getByRole('button', { name: 'Corregir resultado' }).click();
  await pc.locator('.match select').selectOption('3-2');
  await pc.getByRole('button', { name: 'Ganó Ana' }).click();
  await pa.locator('.match .vs', { hasText: '3-2' }).waitFor({ timeout: 8000 });
}, pc);
await step('pase automático en un torneo manual: no hace falta un participante de relleno', async () => {
  const f = pc.locator('form.addmatch');
  await f.locator('input[type=number]').fill('2');
  await f.locator('select').nth(0).selectOption({ label: 'Ana' });
  await f.locator('select').nth(1).selectOption({ label: '🛋️ Pase automático (sin rival)' });
  await f.getByRole('button', { name: 'Agregar' }).click();
  await pc.locator('.match', { hasText: 'Pase automático' }).waitFor({ timeout: 8000 });
  await pa.locator('.swiss-table tbody tr', { hasText: 'Ana' }).filter({ hasText: '2-0' }).waitFor({ timeout: 8000 }); // el pase cuenta como victoria
  if (!(await pa.locator('.swiss-table tbody tr', { hasText: 'Ana' }).innerText()).includes('🛋️')) throw new Error('falta la marca del pase');
  await pc.getByRole('button', { name: 'Borrar pase' }).click(); // un pase puesto por error se puede borrar
  await pa.locator('.swiss-table tbody tr', { hasText: 'Ana' }).filter({ hasText: '1-0' }).waitFor({ timeout: 8000 });
}, pc);
await step('torneo ya jugado con un participante de relleno: se marca y sus combates pasan a ser pases', async () => {
  const d = pc.locator('details.participant', { hasText: 'Beto' });
  await d.locator('summary').click();
  await d.getByRole('button', { name: 'Es el relleno del pase' }).click();
  await d.locator('.pill', { hasText: 'relleno del pase' }).waitFor({ timeout: 8000 });
  await pc.locator('.match', { hasText: 'Pase automático' }).first().waitFor({ timeout: 8000 });
  await pa.waitForFunction(() => document.querySelectorAll('.swiss-table tbody tr').length === 1, null, { timeout: 8000 }); // le llega en vivo
  const rows = (await pa.locator('.swiss-table tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim());
  if (rows.length !== 1 || !/^1 Ana 🛋️ 1-0 3 /.test(rows[0]) || rows.some((r) => /Beto/.test(r))) throw new Error('el relleno no debe salir en la tabla: ' + rows.join(' | '));
  await pc.screenshot({ path: 'tests/e2e/shots/manual-relleno.png', fullPage: true });
  await d.getByRole('button', { name: 'Ya no es el relleno del pase' }).click();
  await pa.locator('.swiss-table tbody tr', { hasText: 'Beto' }).waitFor({ timeout: 8000 });
}, pc);
await step('Xavi no ve botones para reportar', async () => {
  if (await px.getByRole('button', { name: /Ganó/ }).count()) throw new Error('ve botones');
}, px);
await step('coach termina y borra el torneo', async () => {
  await pc.getByRole('button', { name: '🏁 Terminar' }).click();
  await pc.getByText('Terminado').first().waitFor({ timeout: 8000 });
  await pc.getByRole('button', { name: 'Borrar', exact: true }).click();
  await pc.waitForURL(/\/torneos$/, { timeout: 8000 });
  await pc.getByText('Todavía no hay torneos').waitFor({ timeout: 8000 });
}, pc);
console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 10) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

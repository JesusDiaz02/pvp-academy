// Pasaporte, fase 2: misión y Ticket del Mes, meta mensual y sorteo, postales, tickets de torneo y "Pedir entrega".
import { APP, OWNER, chromium, expect, get, mkUser, openAs, put, del, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const A = await mkUser('Ana', 'ana-uid');
const X = await mkUser('Xavi', 'xavi-uid');
const N = await mkUser('Nadie', 'nadie-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const [i, u] of [C, A, X, N].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });
const member = (u) => ({ uid: u.uid, name: u.name, status: 'activo', requestedAt: 1, acceptedPrivacy: true, consentVersion: 'v1', updatedAt: 1, joinedAt: 1 });
await put('owner', 'passportMembers/' + A.uid, member(A));
await put('owner', 'passportMembers/' + X.uid, member(X));
await put('owner', 'passportConfig/main', { codeEveryN: 2, reservePct: 0, passportAt: 100, milestones: [100] });
const ym = new Date().toISOString().slice(0, 7);
const ev = (id, day, kind, extra = {}) => put('owner', 'passportEvents/' + id, { title: id.toUpperCase(), date: `${ym}-${day}`, kind, status: 'abierto', createdAt: 1, createdBy: C.uid, ...extra });
await ev('s1', '01', 'sabado');
await ev('s2', '02', 'sabado');
await ev('gf', '03', 'gran', { postal: true });
await ev('tor', '04', 'torneo');
const st = (u, e, extra = {}) => put('owner', `passportStamps/${e}_${u.uid}`, { uid: u.uid, eventId: e, name: u.name, at: 1, photo: true, campfire: true, complete: true, via: 'qr', ...extra });
for (const e of ['s1', 's2', 'gf', 'tor']) await st(A, e);
await st(X, 's1');

console.log('--- reglas de la fase 2');
expect('un jugador aprobado lee la misión', await get(A, 'passportMissions/' + ym), 404);
expect('un jugador NO publica misiones', await put(A, 'passportMissions/' + ym, { month: ym, eventIds: ['s1'], goal: 1 }), 403);
expect('el admin publica la misión', await put(C, 'passportMissions/' + ym, { month: ym, eventIds: ['s1', 's2', 'gf'], goal: 2, prize: 'Póster' }), 200);
expect('el jugador la lee', await get(A, 'passportMissions/' + ym), 200);
expect('los premios son solo del admin', (await get(A, 'passportPrizes/p1')) + (await put(A, 'passportPrizes/p1', { name: 'x', qty: 1, left: 1, kind: 'premio' })), 806);
expect('el admin crea un premio', await put(C, 'passportPrizes/p1', { name: 'Póster', qty: 2, left: 2, kind: 'premio' }), 200);
const draw = { at: 1, month: ym, prizeId: 'p1', prizeName: 'Póster', units: 1, rule: 'todos', participants: [], winners: [], by: C.uid, byName: 'J' };
expect('un jugador NO hace sorteos', await put(A, 'passportDraws/d1', { ...draw, by: A.uid }), 403);
expect('el admin guarda un sorteo', await put(C, 'passportDraws/d1', draw), 200);
expect('los sorteos no se editan ni se borran', (await put(C, 'passportDraws/d1', { units: 9 }, ['units'])) + (await del(C, 'passportDraws/d1')), 806);
const ask = (u, extra = {}) => ({ uid: u.uid, name: u.name, kind: 'codigo', at: 1, ...extra });
expect('un miembro activo pide su entrega', await put(A, `passportAsks/${A.uid}_codigo`, ask(A)), 200);
expect('NO pide a nombre de otro', await put(A, `passportAsks/${X.uid}_codigo`, ask(X)), 403);
expect('quien no es miembro NO pide', await put(N, `passportAsks/${N.uid}_codigo`, ask(N)), 403);
expect('otro jugador NO lee el pedido', await get(X, `passportAsks/${A.uid}_codigo`), 403);
expect('el admin lo ve y lo borra', (await get(C, `passportAsks/${A.uid}_codigo`)) + (await del(C, `passportAsks/${A.uid}_codigo`)), 400);

console.log('--- interfaz');
await put('owner', 'passportMissions/' + ym, { month: ym, eventIds: ['s1', 's2', 'gf'], goal: 2, prize: 'Póster' }); // lo deja listo para que Ana y Xavi lo vean
await put('owner', 'passportPrizes/p1', { name: 'Póster', donor: 'Aliado', qty: 1, left: 1, kind: 'premio' });
await del(C, 'passportDraws/d1').catch(() => {});
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
const px = await openAs(browser, X, errs);
const open = (page, path) => page.goto(APP + path);

await step('Ana ve su misión completa, 4 quedadas y el premio del mes', async () => {
  await open(pa, '/pasaporte');
  await pa.getByTestId('mission').getByText('3 de 3').waitFor({ timeout: 15000 });
  await pa.getByTestId('next-prizes').getByText('4 quedadas registradas').waitFor();
  await open(pa, '/pasaporte/boveda');
  await pa.getByTestId('prize-month').getByText('Póster').waitFor({ timeout: 10000 });
  await pa.getByTestId('prize-month').getByText(/Calificas con 4 quedadas/).waitFor();
  await pa.screenshot({ path: 'tests/e2e/shots/passport-boveda.png', fullPage: true });
}, pa);
await step('Xavi ve 1 de 3 y que le falta 1 quedada para el premio', async () => {
  await open(px, '/pasaporte');
  await px.getByTestId('mission').getByText('1 de 3').waitFor({ timeout: 15000 });
  await open(px, '/pasaporte/boveda');
  await px.getByTestId('prize-month').getByText(/Te faltan 1 quedadas/).waitFor({ timeout: 10000 });
}, px);
await step('Ana pide la entrega de su código y el admin lo ve marcado "Lo pidió"', async () => {
  await open(pa, '/pasaporte/boveda');
  await pa.getByRole('button', { name: 'Pedir entrega' }).click();
  await pa.getByTestId('ask-sent').waitFor({ timeout: 10000 });
  await open(pc, '/pasaporte/admin/pendientes');
  await pc.getByRole('button', { name: /^Códigos/ }).click();
  await pc.locator('[data-testid=pending-row]', { hasText: 'Ana' }).first().getByText('Lo pidió').waitFor({ timeout: 15000 });
}, pc);
await step('pendientes: Ticket del Mes, postal y ticket de torneo aparecen para Ana (Tickets)', async () => {
  await pc.getByRole('button', { name: /^Tickets/ }).click();
  for (const t of [/Ticket del Mes/, /Postal · GF/, /Ticket de torneo PvP · TOR/]) await pc.locator('[data-testid=pending-row]', { hasText: t }).first().waitFor({ timeout: 10000 });
  if (await pc.locator('[data-testid=pending-row]', { hasText: 'Xavi' }).count()) throw new Error('le debe algo a Xavi');
}, pc);
await step('entregar el Ticket del Mes y la postal: Ana los ve en su vitrina', async () => {
  await pc.locator('[data-testid=pending-row]', { hasText: /Ticket del Mes/ }).getByRole('button', { name: 'Entregar' }).click();
  await pc.locator('[data-testid=pending-row]', { hasText: /Ticket del Mes/ }).waitFor({ state: 'detached', timeout: 10000 });
  await pc.locator('[data-testid=pending-row]', { hasText: /Postal · GF/ }).getByRole('button', { name: 'Entregar' }).click();
  await open(pa, '/pasaporte/boveda');
  await pa.getByTestId('delivery').getByText(/Ticket de/).waitFor({ timeout: 15000 });
  await pa.getByTestId('delivery').getByText('Postal GF').waitFor({ timeout: 10000 });
}, pa);
await step('sorteo del premio del mes: Ana es la única calificada, gana y queda por entregar', async () => {
  await open(pc, '/pasaporte/admin/inventario');
  await pc.getByRole('button', { name: 'Premios', exact: true }).click();
  await pc.getByTestId('qualified').getByText(/^1 calificados/).waitFor({ timeout: 15000 });
  await pc.getByRole('button', { name: 'Realizar sorteo' }).click();
  await pc.getByTestId('draw-result').getByText(/Ana/).waitFor({ timeout: 10000 });
  await pc.getByTestId('prize-row').getByText('quedan 0 de 1').waitFor({ timeout: 10000 });
  await open(pc, '/pasaporte/admin/pendientes');
  await pc.getByRole('button', { name: /^Premios/ }).click();
  await pc.locator('[data-testid=pending-row]', { hasText: 'Ganó el sorteo: Póster' }).getByRole('button', { name: 'Entregar' }).click();
  await open(pa, '/pasaporte/boveda');
  await pa.getByTestId('delivery').getByText('Póster').waitFor({ timeout: 15000 });
}, pc);
await step('publicar misión desde Inventario → Tickets', async () => {
  await open(pc, '/pasaporte/admin/inventario');
  await pc.getByRole('button', { name: 'Tickets', exact: true }).click();
  await pc.getByTestId('mission-editor').getByText('S1').waitFor({ timeout: 15000 });
  await pc.getByLabel(/Premio del mes/).fill('Pin exclusivo');
  await pc.getByRole('button', { name: 'Publicar misión' }).click();
  await pc.getByTestId('mission-msg').waitFor({ timeout: 10000 });
  await pc.getByTestId('mission-done').getByText(/1 entrenador completó la misión: Ana/).waitFor({ timeout: 10000 });
}, pc);
await step('pestaña PvP: el ticket de torneo se le debe a Ana y se marca entregado', async () => {
  await open(pc, '/pasaporte/admin/pvp');
  await pc.getByTestId('torneo-row').getByText('1 asistentes').waitFor({ timeout: 15000 });
  await pc.getByTestId('tpvp-row').getByRole('button', { name: 'Entregado' }).click();
  await pc.getByTestId('tpvp-row').waitFor({ state: 'detached', timeout: 10000 });
}, pc);
await step('Escanear muestra "Últimos registros"', async () => {
  await open(pc, '/pasaporte/admin');
  await pc.getByTestId('feed').waitFor({ timeout: 15000 });
  await pc.screenshot({ path: 'tests/e2e/shots/passport-escanear.png', fullPage: true });
}, pc);
if (errs.filter((e) => !/permission|insufficient/i.test(e)).length) { results.fail++; console.log('FAIL errores de consola:', errs.slice(0, 5)); }
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

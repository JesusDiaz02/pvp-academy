// Pre-registro (acceso aprobado por el coach) y separación PvP / Pasaporte.
import { APP, OWNER, chromium, expect, get, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const A = await mkUser('Ana', 'ana-uid'); // ya aprobada
const N = await mkUser('Nuevo', 'nuevo-uid', { approved: false });
const R = await mkUser('Rechazado', 'rech-uid', { approved: false });
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const [i, u] of [C, A, N, R].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });
await put('owner', 'tournaments/t1', { name: 'Torneo', status: 'inscripcion', leagueId: 'all-1500' });

console.log('--- reglas del pre-registro');
expect('el aprobado lee los torneos', await get(A, 'tournaments/t1'), 200);
expect('el NO aprobado no lee los torneos', await get(N, 'tournaments/t1'), 403);
expect('el NO aprobado no lee la liga', await get(N, 'seasons/segunda-temporada'), 403);
expect('el NO aprobado no lee el pasaporte', await get(N, 'passportEvents/x'), 403);
expect('el NO aprobado sí lee su propio perfil', await get(N, 'users/' + N.uid), 200);
expect('el NO aprobado deja su solicitud', await put(N, 'access/' + N.uid, { uid: N.uid, name: 'Nuevo', status: 'pendiente', requestedAt: 1 }), 200);
expect('NO puede aprobarse solo', await put(N, 'access/' + N.uid, { status: 'aprobado' }, ['status']), 403);
expect('NO puede crear su solicitud ya aprobada', await put(R, 'access/' + R.uid, { uid: R.uid, name: 'R', status: 'aprobado', requestedAt: 1 }), 403);
expect('NO puede dejar solicitud a nombre de otro', await put(N, 'access/' + R.uid, { uid: R.uid, name: 'R', status: 'pendiente', requestedAt: 1 }), 403);
expect('el aprobado no lee solicitudes ajenas', await get(A, 'access/' + N.uid), 403);
expect('el coach aprueba', await put(C, 'access/' + N.uid, { status: 'aprobado' }, ['status']), 200);
expect('ya aprobado, lee los torneos', await get(N, 'tournaments/t1'), 200);
await put(C, 'access/' + R.uid, { uid: R.uid, name: 'Rechazado', status: 'rechazado', requestedAt: 1 });
expect('el rechazado no lee los torneos', await get(R, 'tournaments/t1'), 403);
expect('el rechazado puede volver a solicitar', await put(R, 'access/' + R.uid, { status: 'pendiente', requestedAt: 2 }, ['status', 'requestedAt']), 200);

console.log('--- interfaz');
await resetEmulators();
const C2 = await mkUser('Jesus', OWNER);
const N2 = await mkUser('Nuevo', 'nuevo-uid', { approved: false });
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const [i, u] of [C2, N2].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });
const browser = await chromium.launch();
const errs = [];
const pn = await openAs(browser, N2, errs);
const pc = await openAs(browser, C2, errs);
await step('la cuenta nueva ve "solicitud enviada" y no la app', async () => {
  await pn.getByTestId('access-gate').waitFor({ timeout: 15000 });
  await pn.getByText('Solicitud enviada').waitFor();
  if (await pn.locator('.bottomnav').count()) throw new Error('ve el menú');
}, pn);
await step('el coach ve la solicitud en su panel y la aprueba', async () => {
  await pc.goto(APP + '/coach');
  const r = pc.locator('[data-testid=access-request]', { hasText: 'Nuevo' });
  await r.waitFor({ timeout: 15000 });
  await r.getByRole('button', { name: 'Aprobar' }).click();
}, pc);
await step('la cuenta aprobada entra sola y ve el menú de secciones', async () => {
  await pn.getByTestId('go-pvp').waitFor({ timeout: 15000 });
  await pn.getByTestId('go-pasaporte').waitFor();
  await pn.screenshot({ path: 'tests/e2e/shots/hub.png', fullPage: true });
}, pn);
await step('PvP muestra su menú; Pasaporte el suyo; se puede cambiar de sección', async () => {
  await pn.getByTestId('go-pvp').click();
  await pn.locator('.bottomnav').getByText('Rankings').waitFor({ timeout: 10000 });
  if (await pn.locator('.bottomnav').getByText('Sellos').count()) throw new Error('mezcla menús');
  await pn.getByTitle('Cambiar de sección').click();
  await pn.getByTestId('go-pasaporte').click();
  await pn.locator('.bottomnav').getByText('Sellos').waitFor({ timeout: 10000 });
  if (await pn.locator('.bottomnav').getByText('Rankings').count()) throw new Error('mezcla menús');
  if (await pn.locator('.bottomnav').getByText('Escanear').count()) throw new Error('jugador ve Escanear');
}, pn);
await step('el coach entra al Pasaporte directo al modo admin', async () => {
  await pc.goto(APP + '/');
  await pc.getByTestId('go-pasaporte').click();
  await pc.locator('.bottomnav').getByText('Escanear').waitFor({ timeout: 15000 });
}, pc);
await step('el botón "Aprobar a los usuarios actuales" aprueba perfiles sin solicitud', async () => {
  const old = await mkUser('Viejo', 'viejo-uid', { approved: false });
  await put('owner', 'users/' + old.uid, { uid: old.uid, name: 'Viejo', email: old.email, nickname: 'Viejo', trainerCode: '100000000009' });
  await pc.goto(APP + '/coach');
  await pc.getByText('Cuentas ya registradas').click();
  await pc.getByRole('button', { name: 'Aprobar a los usuarios actuales' }).click();
  await pc.getByText(/Aprobados: \d+/).waitFor({ timeout: 10000 });
  expect('el usuario viejo ya puede leer datos', await get(old, 'passportEvents/x'), 404);
}, pc);
if (errs.filter((e) => !/permission|insufficient/i.test(e)).length) { results.fail++; console.log('FAIL errores de consola:', errs.slice(0, 5)); }
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

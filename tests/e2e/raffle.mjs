// Sorteo con ruleta (reglas de Firestore + interfaz) y lista de movimientos en Novedades.
import { APP, OWNER, chromium, expect, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const u of [C, A, B, X]) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: '111122223333' });

const T = 'tournaments/t1';
await put(C, T, { name: 'Copa Sorteo', leagueId: 'all-1500', status: 'inscripcion', createdBy: C.uid, createdAt: 1 });
for (const u of [A, B, X]) await put(u, `${T}/players/${u.uid}`, { uid: u.uid, name: u.name, at: 1 });

console.log('--- reglas del sorteo');
const raffle = { pool: [A.uid, B.uid], prizes: ['Pase remoto', 'Incienso'], unique: true, winners: [] };
expect('alumna NO configura el sorteo', await put(A, T, { raffle }, ['raffle']), 403);
expect('alumna NO se agrega como ganadora', await put(A, T, { raffle: { ...raffle, winners: [{ uid: A.uid, name: 'Ana', prize: 'Pase remoto', at: 1 }] } }, ['raffle']), 403);
expect('coach configura el sorteo', await put(C, T, { raffle }, ['raffle']), 200);

console.log('--- interfaz');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
await pc.goto(APP + '/torneos/t1');
await pa.goto(APP + '/torneos/t1');

await step('alumna ve la ruleta sin botón de girar', async () => {
  await pa.getByText('Sorteo de premios').waitFor({ timeout: 15000 });
  await pa.getByLabel('Ruleta del sorteo').waitFor({ timeout: 5000 });
  if (await pa.getByRole('button', { name: /Girar/ }).count()) throw new Error('la alumna ve el botón de girar');
  if (await pa.getByRole('button', { name: 'Configurar' }).count()) throw new Error('la alumna ve Configurar');
}, pa);
await step('coach configura: quita a Xavi y cambia los premios', async () => {
  await pc.getByRole('button', { name: 'Configurar' }).click();
  const xavi = pc.locator('.raffle-pool label', { hasText: 'Xavi' });
  if (await xavi.locator('input').isChecked()) throw new Error('Xavi no debería estar marcado (no estaba en el sorteo)');
  await pc.locator('.raffle-pool label', { hasText: 'Xavi' }).locator('input').check();
  await pc.locator('.raffle-pool label', { hasText: 'Xavi' }).locator('input').uncheck();
  await pc.locator('textarea').fill('Pase remoto\nIncienso\nCaramelo raro');
  await pc.getByRole('button', { name: 'Guardar', exact: true }).click();
  await pc.getByText('2 en la ruleta').waitFor({ timeout: 8000 });
  await pc.getByText('Siguiente premio: Pase remoto').waitFor({ timeout: 5000 });
}, pc);
await step('coach agrega a Xavi (3 en la ruleta)', async () => {
  await pc.getByRole('button', { name: 'Configurar' }).click();
  await pc.locator('.raffle-pool label', { hasText: 'Xavi' }).locator('input').check();
  await pc.getByRole('button', { name: 'Guardar', exact: true }).click();
  await pc.getByText('3 en la ruleta').waitFor({ timeout: 8000 });
  await pa.getByText('3 en la ruleta').waitFor({ timeout: 8000 }); // en vivo en la otra pantalla
}, pc);

let first, second;
await step('coach gira: la alumna ve girar y luego el ganador (el mismo en ambas pantallas)', async () => {
  await pc.getByRole('button', { name: /Girar/ }).click();
  await pa.getByText('Girando…').waitFor({ timeout: 8000 });
  // mientras gira, el ganador todavía no aparece en la lista
  if (await pa.locator('.winners li:not(.hidden-winner)').count()) throw new Error('el ganador se ve antes de terminar de girar');
  await pa.locator('.winner-banner').waitFor({ timeout: 15000 });
  await pc.locator('.winner-banner').waitFor({ timeout: 15000 });
  const ta = await pa.locator('.winner-banner').innerText();
  const tc = await pc.locator('.winner-banner').innerText();
  if (ta !== tc) throw new Error(`ganadores distintos: "${ta}" vs "${tc}"`);
  if (!ta.includes('Pase remoto')) throw new Error('primer premio incorrecto: ' + ta);
  first = ta;
  await pa.screenshot({ path: 'tests/e2e/shots/raffle-result.png', fullPage: true });
}, pa);
await step('el ganador sale de la ruleta (2 quedan) y se guarda en la lista', async () => {
  await pa.getByText('2 en la ruleta').waitFor({ timeout: 8000 });
  await pa.locator('.winners li').first().waitFor();
  const n = await pa.locator('.winners li').count();
  if (n !== 1) throw new Error('ganadores en lista: ' + n);
}, pa);
await step('segundo giro: otro ganador y otro premio', async () => {
  await pc.getByRole('button', { name: /Girar/ }).click();
  await pa.waitForFunction(() => document.querySelectorAll('.winners li:not(.hidden-winner)').length === 2, null, { timeout: 20000 });
  second = await pa.locator('.winner-banner').innerText();
  if (!second.includes('Incienso')) throw new Error('segundo premio incorrecto: ' + second);
  if (second === first) throw new Error('ganó la misma persona dos veces');
}, pa);
await step('tercer giro agota la ruleta y el botón se bloquea', async () => {
  await pc.getByRole('button', { name: /Girar/ }).click();
  await pc.waitForFunction(() => document.querySelectorAll('.winners li:not(.hidden-winner)').length === 3, null, { timeout: 20000 });
  await pc.getByRole('button', { name: 'No quedan participantes' }).waitFor({ timeout: 5000 });
  const names = await pc.locator('.winners li strong').allInnerTexts();
  if (new Set(names).size !== 3) throw new Error('ganadores repetidos: ' + names.join(','));
  await pc.screenshot({ path: 'tests/e2e/shots/raffle-done.png', fullPage: true });
}, pc);
await step('reiniciar ganadores', async () => {
  await pc.getByRole('button', { name: 'Configurar' }).click();
  await pc.getByRole('button', { name: /Reiniciar ganadores/ }).click();
  await pc.getByText('3 en la ruleta').waitFor({ timeout: 8000 });
  if (await pc.locator('.winners li').count()) throw new Error('quedaron ganadores');
}, pc);

console.log('--- novedades');
const pn = await openAs(browser, null, errs);
await step('movimientos en rankings en tablas por liga', async () => {
  await pn.goto(APP + '/novedades');
  await pn.getByText('Movimientos en los rankings').first().waitFor({ timeout: 15000 });
  const rows = await pn.locator('.moverstable tr').count();
  if (rows < 2) throw new Error('sin filas de movimientos');
  if (!(await pn.locator('.moverstable .pill.up').count())) throw new Error('sin etiquetas de subida');
  const tableAt = await pn.locator('.movers').first().boundingBox();
  await pn.locator('.movers').first().scrollIntoViewIfNeeded();
  await pn.screenshot({ path: 'tests/e2e/shots/novedades-movers.png' });
  if (!tableAt) throw new Error('tabla no visible');
}, pn);
console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 10) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

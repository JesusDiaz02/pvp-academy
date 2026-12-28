// Pasaporte Digital: solicitud → aprobación, sellos con código temporal (reglas) y flujo en la interfaz.
import { APP, OWNER, chromium, expect, get, mkUser, openAs, put, del, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const T = await mkUser('Docente', 'teacher-uid');
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
await put('owner', 'teachers/' + T.uid, { name: 'Docente' });
for (const [i, u] of [C, T, A, B, X].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });

console.log('--- reglas del pasaporte');
const M = (u, extra = {}) => ({ uid: u.uid, name: u.name, status: 'pendiente', requestedAt: 1, acceptedPrivacy: true, consentVersion: 'v1', updatedAt: 1, ...extra });
expect('el usuario pide unirse (pendiente)', await put(A, 'passportMembers/' + A.uid, M(A)), 200);
expect('NO puede entrar ya activo', await put(B, 'passportMembers/' + B.uid, M(B, { status: 'activo' })), 403);
expect('NO sin aceptar el tratamiento de datos', await put(B, 'passportMembers/' + B.uid, M(B, { acceptedPrivacy: false })), 403);
expect('NO a nombre de otro', await put(A, 'passportMembers/' + X.uid, M(X)), 403);
expect('NO puede aprobarse solo', await put(A, 'passportMembers/' + A.uid, { status: 'activo' }, ['status']), 403);
expect('NO lee la solicitud de otro', await get(B, 'passportMembers/' + A.uid), 403);
expect('el docente la ve pero no aprueba', await get(T, 'passportMembers/' + A.uid), 200);
expect('el docente NO aprueba', await put(T, 'passportMembers/' + A.uid, { status: 'activo' }, ['status']), 403);

// Los sellos exigen ser miembro activo.
const ev = 'passportEvents/e1';
expect('el personal crea un encuentro', await put(T, ev, { title: 'Clase', date: '2026-12-29', status: 'abierto', createdAt: 1, createdBy: T.uid }), 200);
expect('un jugador NO crea encuentros', await put(A, 'passportEvents/e2', { title: 'x', date: '2026-12-29', status: 'abierto', createdAt: 1, createdBy: A.uid }), 403);
expect('el personal publica el código', await put(T, ev + '/codes/current', { code: 'ABC234', expiresAt: Date.now() + 60000 }), 200);
expect('un jugador NO lee el código', await get(A, ev + '/codes/current'), 403);
const S = (u, code, extra = {}) => ({ uid: u.uid, eventId: 'e1', name: u.name, at: 1, via: 'codigo', code, ...extra });
expect('sin estar aprobada NO sella', await put(A, 'passportStamps/e1_' + A.uid, S(A, 'ABC234')), 403);
expect('el coach aprueba', await put(C, 'passportMembers/' + A.uid, { status: 'activo', decidedBy: C.uid }, ['status', 'decidedBy']), 200);
expect('con código equivocado NO sella', await put(A, 'passportStamps/e1_' + A.uid, S(A, 'ZZZ999')), 403);
expect('NO sella a nombre de otro', await put(A, 'passportStamps/e1_' + B.uid, S(B, 'ABC234')), 403);
expect('con el código vigente SÍ sella', await put(A, 'passportStamps/e1_' + A.uid, S(A, 'ABC234')), 200);
expect('no puede editar su sello', await put(A, 'passportStamps/e1_' + A.uid, { at: 5 }, ['at']), 403);
expect('no puede borrar su sello', await del(A, 'passportStamps/e1_' + A.uid), 403);
await put(T, ev + '/codes/current', { code: 'OLD222', expiresAt: Date.now() - 1000 });
await put(C, 'passportMembers/' + B.uid, M(B, { status: 'activo' }));
expect('con el código vencido NO sella', await put(B, 'passportStamps/e1_' + B.uid, S(B, 'OLD222')), 403);
await put(T, ev + '/codes/current', { code: 'NEW333', expiresAt: Date.now() + 60000 });
await put(T, ev, { status: 'cerrado' }, ['status']);
expect('con el encuentro cerrado NO sella', await put(B, 'passportStamps/e1_' + B.uid, S(B, 'NEW333')), 403);
expect('el personal sella a mano', await put(T, 'passportStamps/e1_' + B.uid, { uid: B.uid, eventId: 'e1', name: 'Beto', at: 1, via: 'manual' }), 200);
expect('el personal quita un sello', await del(T, 'passportStamps/e1_' + B.uid), 200);

console.log('--- interfaz');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const px = await openAs(browser, X, errs);
await step('Xavi solicita unirse; el botón exige aceptar los datos', async () => {
  await px.goto(APP + '/pasaporte');
  const btn = px.getByRole('button', { name: 'Solicitar unirme al pasaporte' });
  await btn.waitFor({ timeout: 15000 });
  if (await btn.isEnabled()) throw new Error('permite solicitar sin aceptar');
  await px.getByLabel(/Acepto que se guarden/).check();
  await btn.click();
  await px.getByText('El coach revisará tu solicitud').waitFor({ timeout: 10000 });
}, px);
await step('el coach crea un encuentro y ve el código rotativo', async () => {
  await pc.goto(APP + '/pasaporte/admin');
  await pc.getByLabel('Nombre del encuentro').fill('Clase del martes');
  await pc.getByRole('button', { name: 'Crear encuentro' }).click();
  await pc.getByTestId('live-code').waitFor({ timeout: 15000 });
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(await pc.getByTestId('live-code').innerText())) throw new Error('código con formato raro');
}, pc);
await step('el coach aprueba la solicitud de Xavi', async () => {
  await pc.getByRole('button', { name: /Solicitudes/ }).click();
  await pc.locator('[data-testid=request]', { hasText: 'Xavi' }).getByRole('button', { name: 'Aprobar' }).click();
  await px.getByTestId('credential').waitFor({ timeout: 15000 });
}, pc);
await step('Xavi sella con un código malo (error) y luego con el vigente (animación)', async () => {
  await px.getByLabel('Código del encuentro').fill('AAAAAA');
  await px.getByRole('button', { name: 'Sellar', exact: true }).click();
  await px.getByText(/no es válido o ya venció/).waitFor({ timeout: 10000 });
  await pc.getByRole('button', { name: 'Encuentros' }).click();
  await pc.getByText('Clase del martes').first().click();
  const code = await pc.getByTestId('live-code').innerText();
  await px.getByLabel('Código del encuentro').fill(code);
  await px.getByRole('button', { name: 'Sellar', exact: true }).click();
  await px.getByTestId('stamped').waitFor({ timeout: 10000 });
}, px);
await step('el álbum y la racha se actualizan; el coach ve la asistencia', async () => {
  await px.getByTestId('streak').waitFor();
  await px.waitForFunction(() => document.querySelector('[data-testid=streak]')?.textContent === '1', null, { timeout: 10000 });
  await pc.getByText('Asistencia (1)').waitFor({ timeout: 10000 });
  await px.screenshot({ path: 'tests/e2e/shots/passport.png', fullPage: true });
}, px);
await step('un jugador no ve el enlace de administración ni su página', async () => {
  if (await px.getByText('Administrar →').count()) throw new Error('ve el enlace');
  await px.goto(APP + '/pasaporte/admin');
  await px.getByText('Solo el equipo organizador').waitFor({ timeout: 10000 });
}, px);
if (errs.filter((e) => !/permission|insufficient/i.test(e)).length) { results.fail++; console.log('FAIL errores de consola:', errs.slice(0, 5)); }
await browser.close();
console.log(`\n${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

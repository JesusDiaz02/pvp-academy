// Pasaporte Digital: solicitud → aprobación, asistencia registrada por el admin (foto + Campfire),
// códigos del programa, entregas y modo sin conexión (reglas + interfaz).
import { APP, OWNER, chromium, expect, get, getJson, mkUser, openAs, put, del, resetEmulators, results, step } from './lib.mjs';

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
expect('NO sin autorizar el tratamiento de datos', await put(B, 'passportMembers/' + B.uid, M(B, { acceptedPrivacy: false })), 403);
expect('un menor SIN autorización del acudiente NO entra', await put(B, 'passportMembers/' + B.uid, M(B, { minor: true, guardianOk: false })), 403);
expect('un menor con autorización del acudiente sí pide', await put(B, 'passportMembers/' + B.uid, M(B, { minor: true, guardianOk: true })), 200);
expect('NO a nombre de otro', await put(A, 'passportMembers/' + X.uid, M(X)), 403);
expect('NO puede aprobarse solo', await put(A, 'passportMembers/' + A.uid, { status: 'activo' }, ['status']), 403);
expect('NO puede ponerse su número de pasaporte', await put(A, 'passportMembers/' + A.uid, { passportNumber: '1' }, ['passportNumber']), 403);
expect('NO lee la solicitud de otro', await get(B, 'passportMembers/' + A.uid), 403);
expect('el docente NO lee solicitudes (solo el admin)', await get(T, 'passportMembers/' + A.uid), 403);
expect('el coach aprueba', await put(C, 'passportMembers/' + A.uid, { status: 'activo' }, ['status']), 200);

const ev = 'passportEvents/e1';
expect('el docente NO crea encuentros', await put(T, ev, { title: 'Clase', date: '2026-12-29', kind: 'sabado', status: 'abierto', createdAt: 1, createdBy: T.uid }), 403);
expect('el admin crea un encuentro', await put(C, ev, { title: 'Clase', date: '2026-12-29', kind: 'sabado', status: 'abierto', createdAt: 1, createdBy: C.uid }), 200);
expect('un jugador aprobado ve los encuentros', await get(A, ev), 200);
const S = (u, o = {}) => ({ uid: u.uid, eventId: 'e1', name: u.name, at: 1, photo: true, campfire: true, complete: true, via: 'qr', by: C.uid, ...o });
expect('el entrenador NO se sella solo', await put(A, 'passportStamps/e1_' + A.uid, S(A)), 403);
expect('el docente NO registra asistencia', await put(T, 'passportStamps/e1_' + A.uid, S(A)), 403);
expect('el admin registra asistencia completa', await put(C, 'passportStamps/e1_' + A.uid, S(A)), 200);
expect('"completa" debe coincidir con foto + Campfire', await put(C, 'passportStamps/e1_' + B.uid, S(B, { campfire: false, complete: true })), 403);
expect('el admin registra una asistencia incompleta', await put(C, 'passportStamps/e1_' + B.uid, S(B, { campfire: false, complete: false })), 200);
expect('el id debe ser evento_entrenador (sin duplicados)', await put(C, 'passportStamps/otro_' + A.uid, S(A)), 403);
expect('el entrenador lee su asistencia', await get(A, 'passportStamps/e1_' + A.uid), 200);
expect('NO lee la de otro', await get(A, 'passportStamps/e1_' + B.uid), 403);
expect('el entrenador NO edita ni borra su asistencia', (await put(A, 'passportStamps/e1_' + A.uid, { complete: false }, ['complete'])) + (await del(A, 'passportStamps/e1_' + A.uid)), 806);

const code = (id, extra = {}) => ({ code: id, origin: 'Wild Area', expires: '2027-02-01', kind: 'unico', status: 'disponible', ...extra });
expect('un jugador NO lee códigos', await get(A, 'passportCodes/AAAA1111'), 403);
expect('el admin crea un código', await put(C, 'passportCodes/AAAA1111', code('AAAA1111')), 200);
expect('NO se crea un código ya entregado', await put(C, 'passportCodes/BBBB2222', code('BBBB2222', { status: 'entregado' })), 403);
expect('el admin entrega el código', await put(C, 'passportCodes/AAAA1111', { status: 'entregado', deliveredTo: A.uid }, ['status', 'deliveredTo']), 200);
expect('un código entregado NO se entrega otra vez', await put(C, 'passportCodes/AAAA1111', { status: 'entregado', deliveredTo: B.uid }, ['status', 'deliveredTo']), 403);
expect('ni se borra', await del(C, 'passportCodes/AAAA1111'), 403);
const D = (u, extra = {}) => ({ uid: u.uid, name: u.name, kind: 'codigo', label: 'Código', code: 'AAAA1111', at: 1, by: C.uid, byName: 'Jesus', ...extra });
expect('el admin registra la entrega', await put(C, 'passportDeliveries/d1', D(A)), 200);
expect('el entrenador NO se registra entregas', await put(A, 'passportDeliveries/d2', D(A, { by: A.uid })), 403);
expect('el entrenador lee su entrega', await get(A, 'passportDeliveries/d1'), 200);
expect('NO lee la de otro', await get(B, 'passportDeliveries/d1'), 403);
expect('las entregas no se editan ni se borran', (await put(C, 'passportDeliveries/d1', { label: 'x' }, ['label'])) + (await del(C, 'passportDeliveries/d1')), 806);
expect('el jugador lee las reglas pero NO las cambia', (await get(A, 'passportConfig/main')) + (await put(A, 'passportConfig/main', { codeEveryN: 1 })), 404 + 403);

console.log('--- interfaz');
await resetEmulators();
const C2 = await mkUser('Jesus', OWNER);
const X2 = await mkUser('Xavi', 'xavi-uid');
const A2 = await mkUser('Ana', 'ana-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const [i, u] of [C2, X2, A2].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });
await put('owner', 'passportMembers/' + A2.uid, M(A2, { status: 'activo', joinedAt: 1 }));
await put('owner', 'passportConfig/main', { codeEveryN: 1, reservePct: 0, passportAt: 1, milestones: [1, 5], });

const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C2, errs);
const px = await openAs(browser, X2, errs);
const open = (page, path) => page.goto(APP + path);

await step('Xavi pide unirse: debe autorizar sus datos', async () => {
  await open(px, '/pasaporte');
  const btn = px.getByRole('button', { name: 'Solicitar unirme al pasaporte' });
  await btn.waitFor({ timeout: 15000 });
  if (await btn.isEnabled()) throw new Error('permite solicitar sin autorizar');
  await px.getByLabel(/Autorizo el tratamiento/).check();
  await btn.click();
  await px.getByText('El coach revisará tu solicitud').waitFor({ timeout: 10000 });
}, px);
await step('el coach ve la solicitud en Pendientes y la aprueba', async () => {
  await open(pc, '/pasaporte/admin/pendientes');
  await pc.locator('[data-testid=request]', { hasText: 'Xavi' }).getByRole('button', { name: 'Aprobar' }).click();
  await px.getByTestId('credential').waitFor({ timeout: 15000 });
}, pc);
await step('el coach crea un encuentro y registra a Xavi SOLO con la foto → incompleta', async () => {
  await open(pc, '/pasaporte/admin');
  await pc.getByRole('button', { name: '+ Nuevo' }).click();
  await pc.getByRole('button', { name: 'Crear encuentro' }).click();
  await pc.getByLabel('Buscar por nick').fill('Xav');
  await pc.getByRole('button', { name: 'Xavi', exact: true }).click();
  await pc.getByTestId('checkin').waitFor();
  await pc.getByText('Sale en la foto de la comunidad').click();
  await pc.getByRole('button', { name: 'Guardar asistencia' }).click();
  await pc.getByTestId('incomplete-count').getByText('1 incompletas').waitFor({ timeout: 10000 });
  await pc.getByText('Falta Registrado en Campfire'.replace('Registrado en Campfire', 'el registro en Campfire')).waitFor();
}, pc);
await step('Xavi ve el aviso de incompleta y su contador sigue en 0', async () => {
  await px.getByTestId('incomplete').waitFor({ timeout: 15000 });
  if (!(await px.getByTestId('count').innerText()).startsWith('0')) throw new Error('suma sin estar completa');
}, px);
await step('el coach corrige (completa) y suma; sale la alerta del hito de pasaporte', async () => {
  await pc.getByRole('button', { name: 'Corregir' }).click();
  await pc.getByText('Registrado en Campfire').click();
  await pc.getByRole('button', { name: 'Guardar asistencia' }).click();
  await pc.getByTestId('scan-msg').getByText(/entregar pasaporte físico/).waitFor({ timeout: 10000 });
  await pc.getByTestId('done-count').getByText('1 completas').waitFor();
  await px.getByTestId('passport-due').waitFor({ timeout: 15000 });
  await px.getByTestId('count').getByText('1 quedadas').waitFor();
}, pc);
await step('escanear dos veces no duplica: avisa que ya está registrado', async () => {
  await pc.getByText('Pegar código del QR').click();
  await pc.getByLabel('Código del QR').fill('GBS1:' + X2.uid);
  await pc.getByRole('button', { name: 'Usar' }).click();
  await pc.getByTestId('scan-msg').getByText(/ya está registrado/).waitFor();
  await pc.getByRole('button', { name: 'Cancelar' }).click();
  if ((await pc.getByTestId('done-count').innerText()) !== '1 completas') throw new Error('se duplicó');
}, pc);
await step('un QR ajeno se rechaza', async () => {
  await pc.getByLabel('Código del QR').fill('https://otra-cosa.com');
  await pc.getByRole('button', { name: 'Usar' }).click();
  await pc.getByTestId('scan-msg').getByText(/no es de un pasaporte/).waitFor();
}, pc);
await step('inventario: pegar códigos, ver errores e importar; vence primero el más cercano', async () => {
  await open(pc, '/pasaporte/admin/inventario');
  await pc.getByLabel('Códigos a importar').fill('LATE9999, Navidad, 2027-06-01, unico\nSOON1111, Wild Area, 2027-01-15, 24h\nMID5555, Wild Area, 2027-03-01, unico\nxx, malo');
  await pc.getByText(/3 válidos · 1 con problemas/).waitFor();
  await pc.getByRole('button', { name: /^Importar/ }).click();
  await pc.getByTestId('inv-msg').getByText('Importados: 3').waitFor({ timeout: 10000 });
  await pc.getByTestId('code-stats').getByText('Disponibles').waitFor();
}, pc);
await step('pendientes: Xavi debe pasaporte y 1 código; se ofrece el que vence antes y no se repite', async () => {
  await open(pc, '/pasaporte/admin/pendientes');
  const rowP = pc.locator('[data-testid=pending-row]', { hasText: 'Pasaporte físico' });
  await rowP.waitFor({ timeout: 15000 });
  await rowP.getByLabel(/Número de pasaporte/).fill('007');
  await rowP.getByRole('button', { name: 'Entregar' }).click();
  const rowC = pc.locator('[data-testid=pending-row]', { hasText: 'Código del programa' });
  await rowC.getByRole('button', { name: 'Entregar' }).click();
  if ((await rowC.getByTestId('offered-code').innerText()) !== 'SOON1111') throw new Error('no ofrece el que vence antes');
  await rowC.getByRole('button', { name: 'Confirmar entrega' }).click();
  await pc.locator('[data-testid=pending-row]').first().waitFor({ state: 'detached', timeout: 10000 });
}, pc);
await step('Xavi ve en su Bóveda el código y en su Perfil el N.º de pasaporte y su QR', async () => {
  await open(px, '/pasaporte/boveda');
  await px.getByTestId('delivery').getByText('SOON1111').waitFor({ timeout: 15000 });
  await open(px, '/pasaporte/perfil');
  await px.getByAltText('Mi QR personal').waitFor();
  await px.getByText('N.º 007').waitFor({ timeout: 10000 });
  await px.screenshot({ path: 'tests/e2e/shots/passport-perfil.png', fullPage: true });
}, px);
await step('sin conexión: el admin registra a Ana, queda guardado y se sincroniza al volver', async () => {
  await open(pc, '/pasaporte/admin');
  await pc.getByLabel('Buscar por nick').fill('Ana');
  await pc.getByRole('button', { name: 'Ana', exact: true }).waitFor({ timeout: 15000 });
  await pc.context().setOffline(true);
  await pc.getByRole('button', { name: 'Ana', exact: true }).click();
  await pc.getByText('Sale en la foto de la comunidad').click();
  await pc.getByText('Registrado en Campfire').click();
  await pc.getByRole('button', { name: 'Guardar asistencia' }).click();
  await pc.getByTestId('scan-msg').getByText(/sin conexión/).waitFor({ timeout: 10000 });
  await pc.getByText(/Sin conexión: los registros se guardan/).waitFor();
  await pc.context().setOffline(false);
  await pc.getByTestId('pending').waitFor({ state: 'detached', timeout: 30000 });
  const doc = await getJson('owner', 'passportStamps/' + (await getId()) + '_' + A2.uid);
  if (doc.fields?.complete?.booleanValue !== true) throw new Error('no llegó al servidor');
}, pc);
await step('un jugador no ve las pantallas de admin', async () => {
  await open(px, '/pasaporte/admin');
  await px.getByText('Solo los administradores').waitFor({ timeout: 10000 });
  if (await px.locator('.bottomnav').getByText('Escanear').count()) throw new Error('ve el menú de admin');
}, px);
async function getId() {
  const r = await fetch('http://localhost:8080/v1/projects/demo-pvp/databases/(default)/documents/passportEvents', { headers: { Authorization: 'Bearer owner' } }).then((x) => x.json());
  return r.documents[0].name.split('/').pop();
}
if (errs.filter((e) => !/permission|insufficient|offline|Could not reach|ERR_INTERNET/i.test(e)).length) { results.fail++; console.log('FAIL errores de consola:', errs.slice(0, 5)); }
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

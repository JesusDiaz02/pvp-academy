// Inscripción a la temporada: solicitud del usuario, aprobación, retiro, inscripción tardía y permisos (reglas + interfaz).
import { APP, OWNER, chromium, expect, get, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const T = await mkUser('Docente', 'teacher-uid');
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
await put('owner', 'teachers/' + T.uid, { name: 'Docente' });
for (const [i, u] of [C, T, A, B, X].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });

// ---------------------------------------------------------------- reglas
console.log('--- reglas de la inscripción');
const S = 'seasons/er';
await put(C, S, { name: 'Prueba', startDate: '2026-12-09', endDate: '2027-02-28', totalSessions: 12, createdAt: 1 });
const req = (u, extra = {}) => ({ uid: u.uid, seasonId: 'er', name: u.name, status: 'pendiente', requestedAt: 1, requestedDate: '2026-12-21', enrolledDate: '2026-12-21', acceptedRules: true, acceptedAt: 1, rulesVersion: 'v1', updatedAt: 1, ...extra });
expect('el usuario pide inscribirse (queda pendiente y acepta las reglas)', await put(A, S + '/enrollments/' + A.uid, req(A)), 200);
expect('NO puede inscribirse directamente (estado "inscrito")', await put(B, S + '/enrollments/' + B.uid, req(B, { status: 'inscrito' })), 403);
expect('NO sin aceptar las reglas', await put(B, S + '/enrollments/' + B.uid, req(B, { acceptedRules: false })), 403);
expect('NO a nombre de otro usuario', await put(A, S + '/enrollments/' + X.uid, req(X)), 403);
expect('NO con campos de administración (aprobación)', await put(B, S + '/enrollments/' + B.uid, req(B, { enrolledAt: 1 })), 403);
expect('NO puede aprobarse a sí mismo', await put(A, S + '/enrollments/' + A.uid, { status: 'inscrito' }, ['status']), 403);
expect('NO puede cambiar su fecha de inscripción', await put(A, S + '/enrollments/' + A.uid, { enrolledDate: '2026-12-01' }, ['enrolledDate']), 403);
expect('lee su propia inscripción', await get(A, S + '/enrollments/' + A.uid), 200);
expect('NO lee la inscripción de otro', await get(B, S + '/enrollments/' + A.uid), 403);
expect('el docente las ve pero NO las modifica', await get(T, S + '/enrollments/' + A.uid), 200);
expect('el docente NO aprueba', await put(T, S + '/enrollments/' + A.uid, { status: 'inscrito' }, ['status']), 403);
expect('el administrador aprueba', await put(C, S + '/enrollments/' + A.uid, { status: 'inscrito', enrolledAt: 2, decidedBy: C.uid }, ['status', 'enrolledAt', 'decidedBy']), 200);
expect('el jugador inscrito se retira por su cuenta', await put(A, S + '/enrollments/' + A.uid, { status: 'retirado', withdrawnAt: 3, updatedAt: 3 }, ['status', 'withdrawnAt', 'updatedAt']), 200);
expect('y puede volver a solicitar', await put(A, S + '/enrollments/' + A.uid, { status: 'pendiente', requestedAt: 4, acceptedRules: true, updatedAt: 4 }, ['status', 'requestedAt', 'acceptedRules', 'updatedAt']), 200);
await put(C, S + '/enrollments/' + A.uid, { status: 'rechazada' }, ['status']);
expect('tras un rechazo puede volver a solicitar', await put(A, S + '/enrollments/' + A.uid, { status: 'pendiente', requestedAt: 5, updatedAt: 5 }, ['status', 'requestedAt', 'updatedAt']), 200);
const audit = (u, action, uidField = u.uid) => ({ at: 1, by: u.uid, byName: u.name, action, playerUid: uidField, reason: 'r' });
expect('el jugador deja constancia de su solicitud', await put(A, S + '/audit/a1', audit(A, 'inscripción: solicitud')), 200);
expect('el jugador deja constancia de su retiro', await put(A, S + '/audit/a2', audit(A, 'inscripción: retiro')), 200);
expect('NO puede escribir otras acciones en el historial', await put(A, S + '/audit/a3', audit(A, 'corrección')), 403);
expect('NO puede dejar constancia a nombre de otro jugador', await put(A, S + '/audit/a4', audit(A, 'inscripción: solicitud', B.uid)), 403);

// ---------------------------------------------------------------- interfaz
console.log('--- interfaz: de la solicitud a la clasificación');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
const pb = await openAs(browser, B, errs);
const px = await openAs(browser, X, errs);
const rowsOf = async (page) => (await page.locator('.league-table tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim());
const waitRows = async (page, check, ms = 15000) => {
  const t0 = Date.now();
  let last = [];
  while (Date.now() - t0 < ms) {
    last = await rowsOf(page).catch(() => []);
    if (check(last)) return last;
    await page.waitForTimeout(250);
  }
  throw new Error('filas: ' + last.join(' | '));
};
const tab = (page, name) => page.getByRole('button', { name, exact: true }).click();
const QUESTION = '¿Deseas participar oficialmente en la Segunda Temporada de GoBaqSquad Academy?';

await step('el administrador entra y la temporada se crea sola', async () => {
  await pc.goto(APP + '/liga/admin');
  await pc.getByText('Para empezar a cargar los datos reales').waitFor({ timeout: 15000 });
}, pc);
await step('Ana ve la pregunta con sus dos opciones y no se le piden datos otra vez', async () => {
  await pa.goto(APP + '/liga');
  await pa.getByText(QUESTION).waitFor({ timeout: 15000 });
  await pa.getByRole('button', { name: 'Sí, quiero participar en la liga' }).waitFor();
  await pa.getByRole('button', { name: 'No, por ahora solo quiero utilizar la aplicación' }).waitFor();
  if (await pa.getByPlaceholder(/nombre|usuario|correo/i).count()) throw new Error('pide datos que ya están en el perfil');
  await pa.screenshot({ path: 'tests/e2e/shots/enroll-ask.png', fullPage: true });
}, pa);
await step('"No, por ahora" se recuerda, y puede cambiar de opinión', async () => {
  await pa.getByRole('button', { name: 'No, por ahora solo quiero utilizar la aplicación' }).click();
  await pa.getByText('Por ahora solo usas la aplicación.').waitFor({ timeout: 5000 });
  await pa.reload();
  await pa.getByText('Por ahora solo usas la aplicación.').waitFor({ timeout: 10000 });
  await pa.getByRole('button', { name: 'Quiero participar en la liga' }).click();
  await pa.getByText(QUESTION).waitFor({ timeout: 5000 });
}, pa);
await step('para confirmar hay que aceptar las reglas; queda como solicitud pendiente', async () => {
  await pa.getByRole('button', { name: 'Sí, quiero participar en la liga' }).click();
  const confirmBtn = pa.getByRole('button', { name: 'Confirmar mi participación' });
  if (await confirmBtn.isEnabled()) throw new Error('permite confirmar sin aceptar las reglas');
  await pa.locator('.enrollcard').getByText(/Constancia \(40\)/).waitFor({ timeout: 3000 });
  await pa.getByLabel(/He leído y acepto las reglas/).check();
  await pa.screenshot({ path: 'tests/e2e/shots/enroll-confirm.png', fullPage: true });
  await confirmBtn.click();
  await pa.locator('.pill', { hasText: 'Solicitud pendiente' }).waitFor({ timeout: 10000 });
  await pa.getByText(/no sumas puntos ni apareces en la clasificación/).waitFor({ timeout: 3000 });
}, pa);
await step('el administrador ve los contadores y la solicitud con su fecha', async () => {
  await pc.goto(APP + '/liga/admin?t=inscripciones');
  const row = pc.locator('.enrollrow', { hasText: 'Ana' });
  await row.locator('.pill', { hasText: 'Solicitud pendiente' }).waitFor({ timeout: 10000 });
  const hoy = new Date().toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
  const t = (await row.innerText()).replace(/\s+/g, ' ');
  if (!t.includes('Solicitó el') || !t.includes(hoy) || !t.includes('aceptó las reglas')) throw new Error(t);
  const stat = async (label) => (await pc.locator('.stat', { hasText: label }).locator('strong').innerText()).trim();
  if ((await stat('solicitudes')) !== '1' || (await stat('pendientes')) !== '1' || (await stat('confirmados')) !== '0') throw new Error('contadores');
  await pc.screenshot({ path: 'tests/e2e/shots/enroll-admin.png', fullPage: true });
}, pc);
await step('rechazar exige motivo; la jugadora ve el rechazo y puede volver a solicitar', async () => {
  await pc.getByRole('button', { name: 'Rechazar a Ana' }).click();
  await pc.getByText('⚠️ Escribe el motivo (arriba)').waitFor({ timeout: 5000 });
  await pc.getByLabel('Motivo del cambio de inscripción').fill('Todavía no ha venido a ninguna sesión');
  await pc.getByRole('button', { name: 'Rechazar a Ana' }).click();
  await pc.locator('.enrollrow', { hasText: 'Ana' }).locator('.pill', { hasText: 'Solicitud rechazada' }).waitFor({ timeout: 10000 });
  await pa.reload();
  await pa.getByText(/Tu solicitud anterior no fue aprobada/).waitFor({ timeout: 10000 });
  await pa.getByRole('button', { name: 'Sí, quiero participar en la liga' }).click();
  await pa.getByLabel(/He leído y acepto las reglas/).check();
  await pa.getByRole('button', { name: 'Confirmar mi participación' }).click();
  await pa.locator('.pill', { hasText: 'Solicitud pendiente' }).waitFor({ timeout: 10000 });
}, pc);
await step('al aprobar, Ana pasa a inscrita y aparece en la clasificación sin puntos regalados', async () => {
  await pc.reload();
  await pc.getByRole('button', { name: 'Aprobar a Ana' }).click();
  await pc.locator('.enrollrow', { hasText: 'Ana' }).locator('.pill', { hasText: 'Inscrito' }).waitFor({ timeout: 10000 });
  await pa.reload();
  await pa.locator('.pill', { hasText: 'Inscrito' }).first().waitFor({ timeout: 10000 });
  const rows = await waitRows(pa, (r) => r.length === 1);
  if (!/^1 Ana 0 0 0 0 0$/.test(rows[0])) throw new Error('la inscripción no debe sumar puntos: ' + rows[0]);
}, pc);
await step('Beto también pide y se aprueba; Xavi sigue sin inscribirse y usa el resto de la app', async () => {
  await pb.goto(APP + '/liga');
  await pb.getByRole('button', { name: 'Sí, quiero participar en la liga' }).click();
  await pb.getByLabel(/He leído y acepto las reglas/).check();
  await pb.getByRole('button', { name: 'Confirmar mi participación' }).click();
  await pb.locator('.pill', { hasText: 'Solicitud pendiente' }).waitFor({ timeout: 10000 });
  await pc.reload();
  await pc.getByRole('button', { name: 'Aprobar a Beto' }).click();
  await pc.locator('.enrollrow', { hasText: 'Beto' }).locator('.pill', { hasText: 'Inscrito' }).waitFor({ timeout: 10000 });
  await px.goto(APP + '/rankings');
  await px.getByRole('heading', { name: 'Rankings' }).waitFor({ timeout: 15000 });
  await px.goto(APP + '/liga');
  await px.getByText(QUESTION).waitFor({ timeout: 10000 });
  const rows = await waitRows(pb, (r) => r.length === 2);
  if (rows.some((r) => /Xavi/.test(r))) throw new Error('Xavi no está inscrito y aparece');
  await pc.reload();
  const row = pc.locator('.enrollrow', { hasText: 'Xavi' });
  await row.locator('.pill', { hasText: 'No inscrito' }).waitFor({ timeout: 8000 });
  await row.getByRole('button', { name: 'Inscribir directamente a Xavi' }).waitFor({ timeout: 3000 });
}, pb);

await step('inscripción tardía: registrar la jornada del 9 dic pide evidencia y no inventa nada a quien no participó', async () => {
  await pc.goto(APP + '/liga/sesion/nueva?n=1&fecha=2026-12-09');
  await pc.getByRole('heading', { name: 'Nueva sesión' }).waitFor({ timeout: 8000 });
  await pc.locator('.raffle-pool label', { hasText: 'Ana' }).locator('input').check(); // solo Ana participó
  await pc.getByLabel('Estado del torneo semanal').selectOption('cancelado');
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText(/Escribe la evidencia de que participaron antes de inscribirse/).waitFor({ timeout: 5000 });
  const warn = (await pc.locator('.warnbox', { hasText: 'se inscribió después de esta sesión' }).innerText()).replace(/\s+/g, ' ');
  if (!warn.includes('Ana') || warn.includes('Beto')) throw new Error('solo debe nombrar a Ana: ' + warn);
  await pc.getByLabel('Evidencia de participación').fill('Foto de la lista de asistencia del 9 de diciembre');
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText('✅ Sesión publicada y clasificación actualizada.').waitFor({ timeout: 15000 });
  const rows = await waitRows(pb, (r) => r.some((x) => /^1 Ana 3 0 0 0 3$/.test(x)));
  if (!rows.some((r) => /^2 Beto 0 0 0 0 0$/.test(r))) throw new Error('Beto no participó y no debe tener puntos: ' + rows.join(' | '));
}, pc);
await step('la evidencia queda en el historial, con responsable y fecha', async () => {
  await pc.goto(APP + '/liga/admin?t=historial');
  const item = pc.locator('.audititem', { hasText: 'inscripción tardía' }).first();
  await item.waitFor({ timeout: 10000 });
  const t = (await item.innerText()).replace(/\s+/g, ' ');
  for (const w of ['Ana', 'sesión 1', 'Foto de la lista de asistencia', 'Responsable: Jesus']) if (!t.includes(w)) throw new Error(`falta "${w}": ${t}`);
  const solicitud = pc.locator('.audititem', { hasText: 'inscripción: solicitud' }).filter({ hasText: 'Ana' }).first();
  await solicitud.waitFor({ timeout: 8000 });
  const aprob = pc.locator('.audititem', { hasText: 'Solicitud aprobada' }).first();
  await aprob.waitFor({ timeout: 8000 });
  if (!(await aprob.innerText()).includes('Responsable: Jesus')) throw new Error('la aprobación no tiene responsable');
  const rech = pc.locator('.audititem', { hasText: 'Todavía no ha venido a ninguna sesión' }).first();
  await rech.waitFor({ timeout: 8000 });
  await pc.screenshot({ path: 'tests/e2e/shots/enroll-audit.png', fullPage: true });
}, pc);

await step('el jugador se retira por su cuenta; sale de la clasificación cuando el administrador valida y conserva su historial', async () => {
  await pb.goto(APP + '/liga');
  await pb.locator('.pill', { hasText: 'Inscrito' }).first().waitFor({ timeout: 10000 });
  await pb.getByText('Retirarme de la liga').click();
  await pb.getByLabel('Motivo del retiro').fill('No voy a poder asistir');
  await pb.getByRole('button', { name: 'Retirarme', exact: true }).click();
  await pb.getByText(/Te retiraste de la liga/).waitFor({ timeout: 10000 });
  if (await pb.getByText('Mi puntuación').count()) throw new Error('un jugador retirado no debe ver su puntuación de la liga');
  await pc.goto(APP + '/liga/admin');
  await pc.getByText('Cambió la lista de inscritos').waitFor({ timeout: 10000 });
  await pc.getByRole('button', { name: 'Validar y actualizar la clasificación' }).click();
  await pc.getByText('✅ Clasificación actualizada.').waitFor({ timeout: 15000 });
  await pa.goto(APP + '/liga');
  const rows = await waitRows(pa, (r) => r.length === 1);
  if (!/^1 Ana /.test(rows[0])) throw new Error(rows.join(' | '));
  await pc.goto(APP + '/liga/admin?t=inscripciones');
  const row = pc.locator('.enrollrow', { hasText: 'Beto' });
  await row.locator('.pill', { hasText: 'Retirado' }).waitFor({ timeout: 10000 });
  if (!(await row.innerText()).includes('se retiró el')) throw new Error('falta la fecha del retiro');
  await pc.goto(APP + '/liga/admin?t=historial');
  const ret = pc.locator('.audititem', { hasText: 'inscripción: retiro' }).filter({ hasText: 'No voy a poder asistir' }).first();
  await ret.waitFor({ timeout: 8000 });
  if (!(await ret.innerText()).includes('Responsable: Beto')) throw new Error('el retiro debe quedar a nombre del jugador');
}, pb);
await step('el administrador reinscribe y modifica la fecha de inscripción (con motivo), todo auditado', async () => {
  await pc.goto(APP + '/liga/admin?t=inscripciones');
  await pc.getByRole('button', { name: 'Reinscribir a Beto' }).click();
  await pc.getByText('⚠️ Escribe el motivo (arriba)').waitFor({ timeout: 5000 });
  await pc.getByLabel('Motivo del cambio de inscripción').fill('Pudo volver a asistir');
  await pc.getByRole('button', { name: 'Reinscribir a Beto' }).click();
  await pc.getByText('✅ Beto: inscrito. Clasificación actualizada.').waitFor({ timeout: 15000 }); // termina de recalcular
  await pc.locator('.enrollrow', { hasText: 'Beto' }).locator('.pill', { hasText: 'Inscrito' }).waitFor({ timeout: 10000 });
  const modify = pc.getByRole('button', { name: 'Modificar la inscripción de Beto' });
  await modify.evaluate((el) => el.scrollIntoView({ block: 'center' })); // que la barra fija de abajo no lo tape
  await modify.click();
  await pc.getByLabel('Fecha de inscripción').fill('2026-12-01');
  await pc.getByLabel('Motivo del cambio de inscripción').fill('Se unió el 1 de diciembre, pero se registró después');
  const save = pc.getByRole('button', { name: 'Guardar cambio' });
  await save.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await save.click();
  await pc.locator('.enrollrow', { hasText: 'Beto' }).getByText(/inscrito desde el 1 dic 2026/).waitFor({ timeout: 15000 });
  await pc.getByText('✅ Beto: inscrito. Clasificación actualizada.').waitFor({ timeout: 15000 });
  await pc.goto(APP + '/liga/admin?t=historial');
  const f = pc.locator('.audititem', { hasText: 'fecha de inscripción' }).first();
  await f.waitFor({ timeout: 8000 });
  const t = (await f.innerText()).replace(/\s+/g, ' ');
  if (!t.includes('Ahora: 2026-12-01') || !t.includes('Se unió el 1 de diciembre')) throw new Error(t);
}, pc);
await step('quien ya estaba inscrito antes de una jornada no necesita evidencia para ella', async () => {
  // Beto figura inscrito desde el 1 de diciembre: la jornada del 9 ya no es "anterior a su inscripción"
  await pc.goto(APP + '/liga/sesion/nueva?n=2&fecha=2026-12-16');
  await pc.getByRole('heading', { name: 'Nueva sesión' }).waitFor({ timeout: 8000 });
  await pc.locator('.raffle-pool label', { hasText: 'Beto' }).locator('input').check();
  if (await pc.getByLabel('Evidencia de participación').count()) throw new Error('pide evidencia a alguien inscrito antes de la sesión');
}, pc);

console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 8) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

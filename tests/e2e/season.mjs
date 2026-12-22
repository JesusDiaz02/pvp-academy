// GoBaqSquad Academy — Segunda Temporada: permisos por rol (reglas de Firestore) y recorrido completo en el navegador.
import { APP, OWNER, chromium, del, expect, get, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER); // administrador y coach principal
const T = await mkUser('Docente', 'teacher-uid');
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
await put('owner', 'teachers/' + T.uid, { name: 'Docente' });
for (const [i, u] of [C, T, A, B, X].entries()) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: String(100000000000 + i) });

// ---------------------------------------------------------------- permisos (reglas)
console.log('--- reglas: roles y temporada');
const S = 'seasons/rt';
const session = (extra = {}) => ({ number: 1, date: '2026-12-09', status: 'borrador', attendance: { [A.uid]: true }, grades: {}, weekly: { status: 'pendiente', entries: [] }, createdAt: 1, createdBy: C.uid, updatedAt: 1, updatedBy: C.uid, ...extra });
expect('un jugador NO se hace docente', await put(A, 'teachers/' + A.uid, { name: 'Ana' }), 403);
expect('un docente NO nombra docentes', await put(T, 'teachers/' + B.uid, { name: 'Beto' }), 403);
expect('el coach principal sí nombra docentes', await put(C, 'teachers/' + X.uid, { name: 'Xavi' }), 200);
expect('el coach principal sí los quita', await del(C, 'teachers/' + X.uid), 200);
expect('jugador NO crea la temporada', await put(A, S, { name: 'x' }), 403);
expect('docente NO crea la temporada', await put(T, S, { name: 'x' }), 403);
expect('administrador crea la temporada', await put(C, S, { name: 'Prueba', startDate: '2026-12-09', endDate: '2027-02-28', totalSessions: 12, createdAt: 1 }), 200);
expect('todos leen los datos de la temporada', await get(A, S), 200);
const enr = (u, status = 'inscrito') => ({ uid: u.uid, seasonId: 'rt', name: u.name, status, requestedAt: 1, acceptedRules: false, updatedAt: 1 });
expect('administrador inscribe jugadores', await put(C, S + '/enrollments/' + A.uid, enr(A)), 200);
await put(C, S + '/enrollments/' + B.uid, enr(B));
expect('jugador ve su propia inscripción', await get(A, S + '/enrollments/' + A.uid), 200);
expect('jugador NO ve la inscripción de otro', await get(A, S + '/enrollments/' + B.uid), 403);
expect('docente ve las inscripciones', await get(T, S + '/enrollments/' + A.uid), 200);
expect('docente NO inscribe', await put(T, S + '/enrollments/' + X.uid, enr(X)), 403);

console.log('--- reglas: sesiones (el docente solo toca taller y notas)');
expect('administrador crea una sesión', await put(C, S + '/sessions/s1', session()), 200);
expect('docente NO crea sesiones', await put(T, S + '/sessions/s2', session({ number: 2 })), 403);
expect('jugador NO lee sesiones en bruto', await get(A, S + '/sessions/s1'), 403);
expect('docente lee sesiones', await get(T, S + '/sessions/s1'), 200);
expect('docente califica (notas y taller)', await put(T, S + '/sessions/s1', { grades: { [A.uid]: 4 }, workshop: { title: 'Tipos' }, updatedAt: 2, updatedBy: T.uid }, ['grades', 'workshop', 'updatedAt', 'updatedBy']), 200);
expect('docente NO cambia la asistencia', await put(T, S + '/sessions/s1', { attendance: { [A.uid]: false } }, ['attendance']), 403);
expect('docente NO publica (no cambia el estado)', await put(T, S + '/sessions/s1', { status: 'publicada' }, ['status']), 403);
expect('docente NO toca el torneo', await put(T, S + '/sessions/s1', { weekly: { status: 'cancelado', entries: [] } }, ['weekly']), 403);
expect('docente NO cambia la fecha', await put(T, S + '/sessions/s1', { date: '2026-12-10' }, ['date']), 403);
expect('jugador NO modifica sesiones', await put(A, S + '/sessions/s1', { grades: { [A.uid]: 5 } }, ['grades']), 403);
expect('administrador corrige la asistencia', await put(C, S + '/sessions/s1', { attendance: { [A.uid]: true, [B.uid]: true } }, ['attendance']), 200);
expect('jugador NO borra sesiones', await del(A, S + '/sessions/s1'), 403);

console.log('--- reglas: Checkpoints, ajustes, historial y clasificación');
expect('administrador guarda un Checkpoint', await put(C, S + '/checkpoints/c1', { type: 'challenge', label: 'Challenge', published: false, status: 'pendiente', entries: [] }), 200);
expect('docente NO guarda Checkpoints', await put(T, S + '/checkpoints/c1', { published: true }, ['published']), 403);
expect('jugador NO lee Checkpoints en bruto', await get(A, S + '/checkpoints/c1'), 403);
const adj = (by, extra = {}) => ({ uid: A.uid, category: 'constancia', delta: 3, reason: 'Prueba', exception: false, by, byName: 'x', at: 1, ...extra });
expect('administrador registra un ajuste manual', await put(C, S + '/adjustments/a1', adj(C.uid)), 200);
expect('el ajuste NO se puede editar', await put(C, S + '/adjustments/a1', { delta: 99 }, ['delta']), 403);
expect('el ajuste NO se puede borrar', await del(C, S + '/adjustments/a1'), 403);
expect('un ajuste NO se firma como otro usuario', await put(C, S + '/adjustments/a2', adj(A.uid)), 403);
expect('docente NO registra ajustes', await put(T, S + '/adjustments/a3', adj(T.uid)), 403);
expect('jugador NO ve los ajustes en bruto', await get(A, S + '/adjustments/a1'), 403);
const audit = (by) => ({ at: 1, by, byName: 'x', action: 'corrección', reason: 'r' });
expect('docente deja constancia en el historial', await put(T, S + '/audit/h1', audit(T.uid)), 200);
expect('administrador deja constancia', await put(C, S + '/audit/h2', audit(C.uid)), 200);
expect('el historial NO se firma como otro usuario', await put(T, S + '/audit/h3', audit(C.uid)), 403);
expect('jugador NO escribe en el historial', await put(A, S + '/audit/h4', audit(A.uid)), 403);
expect('el historial NO se edita', await put(C, S + '/audit/h2', { reason: 'cambiado' }, ['reason']), 403);
expect('el historial NO se borra', await del(C, S + '/audit/h2'), 403);
expect('jugador NO lee el historial', await get(A, S + '/audit/h2'), 403);
expect('docente lee el historial', await get(T, S + '/audit/h2'), 200);
expect('administrador publica la clasificación', await put(C, S + '/standings/current', { rows: [], computedAt: 1, computedBy: C.uid, publishedSessions: 1, totalSessions: 12 }), 200);
expect('todos leen la clasificación publicada', await get(A, S + '/standings/current'), 200);
expect('jugador NO escribe la clasificación', await put(A, S + '/standings/current', { rows: [] }), 403);
expect('docente NO escribe la clasificación', await put(T, S + '/standings/current', { rows: [] }), 403);
await put(C, S + '/progress/' + A.uid, { uid: A.uid, name: 'Ana', total: 5 });
await put(C, S + '/progress/' + B.uid, { uid: B.uid, name: 'Beto', total: 4 });
expect('jugador lee su propio progreso', await get(A, S + '/progress/' + A.uid), 200);
expect('jugador NO lee el progreso de otro', await get(A, S + '/progress/' + B.uid), 403);
expect('docente lee el progreso', await get(T, S + '/progress/' + B.uid), 200);
expect('jugador NO escribe su progreso', await put(A, S + '/progress/' + A.uid, { total: 100 }), 403);
expect('administrador crea un reto', await put(C, S + '/challenges/r1', { name: 'Reto', status: 'abierto', createdAt: 1 }), 200);
expect('todos ven los retos', await get(A, S + '/challenges/r1'), 200);
expect('jugador NO crea retos', await put(A, S + '/challenges/r2', { name: 'x' }), 403);
const exam = { title: 'Taller', periodId: 'p', status: 'borrador', questions: [], maxPoints: 1, reveal: true, createdBy: T.uid, createdAt: 1 };
expect('docente crea exámenes (talleres con preguntas)', await put(T, 'exams/ex1', exam), 200);
expect('jugador NO crea exámenes', await put(A, 'exams/ex2', { ...exam, createdBy: A.uid }), 403);

// ---------------------------------------------------------------- interfaz
console.log('--- interfaz: temporada de punta a punta');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
const pb = await openAs(browser, B, errs);
const pt = await openAs(browser, T, errs);
const px = await openAs(browser, X, errs);
const rowsOf = async (page) => (await page.locator('.league-table tbody tr').allInnerTexts()).map((r) => r.replace(/\s+/g, ' ').trim());
const waitRow = async (page, re, ms = 15000) => {
  const t0 = Date.now();
  let last = [];
  while (Date.now() - t0 < ms) {
    last = await rowsOf(page).catch(() => []);
    if (last.some((r) => re.test(r))) return last;
    await page.waitForTimeout(250);
  }
  throw new Error(`no apareció ${re}; filas: ${last.join(' | ')}`);
};
const tab = (page, name) => page.getByRole('button', { name, exact: true }).click();

await step('el menú tiene "Liga" y la temporada se configura sola con sus 4 Checkpoints', async () => {
  await pc.goto(APP + '/liga/admin');
  await pc.getByText('Para empezar a cargar los datos reales').waitFor({ timeout: 15000 });
  await tab(pc, 'Checkpoints');
  await pc.getByText('League Challenge de diciembre').waitFor({ timeout: 10000 });
  const dates = [];
  for (const l of ['League Challenge de diciembre', 'League Challenge de enero', 'League Challenge de febrero', 'League Cup']) dates.push(await pc.getByLabel(`Fecha de ${l}`).inputValue());
  if (dates.join(',') !== '2026-12-27,2027-01-31,2027-02-14,') throw new Error('fechas: ' + dates.join(','));
  await pc.screenshot({ path: 'tests/e2e/shots/liga-checkpoints.png', fullPage: true });
}, pc);
await step('las fechas de los Checkpoints se pueden editar (la League Cup por confirmar)', async () => {
  await pc.getByLabel('Fecha de League Cup').fill('2027-02-20');
  await pc.getByLabel('Guardar League Cup').click();
  await pc.getByText('✅ Guardado.').first().waitFor({ timeout: 8000 });
  await pc.reload();
  await tab(pc, 'Checkpoints');
  await pc.getByLabel('Fecha de League Cup').waitFor({ timeout: 10000 });
  if ((await pc.getByLabel('Fecha de League Cup').inputValue()) !== '2027-02-20') throw new Error('no se guardó');
}, pc);
await step('inscribir jugadores: Ana y Beto sí (directamente), Xavi no', async () => {
  await pc.goto(APP + '/liga/admin?t=inscripciones');
  for (const n of ['Ana', 'Beto']) {
    await pc.getByRole('button', { name: `Inscribir directamente a ${n}` }).click();
    await pc.getByRole('button', { name: `Retirar a ${n}` }).waitFor({ timeout: 10000 });
  }
  await pc.locator('.stat', { hasText: 'confirmados' }).getByText('2', { exact: true }).waitFor({ timeout: 8000 });
}, pc);

await step('registrar la primera jornada (9 dic 2026) con su fecha original: asistencia, taller, notas y torneo', async () => {
  await pc.goto(APP + '/liga/admin?t=sesiones');
  await pc.getByRole('link', { name: 'Registrar la primera jornada (9 dic 2026)' }).click();
  await pc.getByRole('heading', { name: 'Nueva sesión' }).waitFor({ timeout: 8000 });
  if ((await pc.getByLabel('Fecha de la sesión').inputValue()) !== '2026-12-09') throw new Error('fecha');
  if ((await pc.getByLabel('Número de sesión').inputValue()) !== '1') throw new Error('número');
  await pc.getByText('Jornada anterior (histórica)').waitFor({ timeout: 3000 });
  await pc.locator('.raffle-pool label', { hasText: 'Ana' }).locator('input').check();
  await pc.locator('.raffle-pool label', { hasText: 'Beto' }).locator('input').check();
  await pc.getByLabel('Título del taller').fill('Tipos y debilidades');
  await pc.getByLabel('Nota de Ana').selectOption('4.5');
  await pc.getByLabel('Nota de Beto').selectOption('3');
  await pc.getByLabel('Estado del torneo semanal').selectOption('jugado');
  await pc.getByLabel('Nombre del participante externo').fill('Visitante');
  await pc.getByRole('button', { name: '+ Externo' }).click();
  await pc.getByLabel('Agregar inscrito').selectOption({ label: 'Ana' });
  await pc.getByRole('button', { name: 'Agregar', exact: true }).click();
  await pc.getByLabel('Agregar inscrito').selectOption({ label: 'Beto' });
  await pc.getByRole('button', { name: 'Agregar', exact: true }).click();
  await pc.screenshot({ path: 'tests/e2e/shots/liga-session.png', fullPage: true });
  // Ana y Beto se inscribieron después del 9 de diciembre: registrar su participación de esa jornada exige evidencia
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText(/Escribe la evidencia de que participaron antes de inscribirse/).waitFor({ timeout: 5000 });
  await pc.getByLabel('Evidencia de participación').fill('Lista de asistencia en papel del 9 de diciembre');
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText('✅ Sesión publicada y clasificación actualizada.').waitFor({ timeout: 15000 });
}, pc);
await step('la jornada histórica se calcula igual: Constancia 3, Formación (4,5/60×20)=1,5, Competencia 2 (el externo fue 1.º)', async () => {
  await pa.goto(APP + '/liga');
  const rows = await waitRow(pa, /^1 Ana 3 1,5 2 0 6,5$/);
  if (!rows.some((r) => /^2 Beto 3 1 1 0 5$/.test(r))) throw new Error(rows.join(' | '));
  if (rows.length !== 2) throw new Error('el externo no debe aparecer en la clasificación: ' + rows.join(' | '));
  await pa.getByText('Mi puntuación').waitFor({ timeout: 5000 });
  await pa.screenshot({ path: 'tests/e2e/shots/liga-home.png', fullPage: true });
}, pa);
await step('no se duplica una jornada que ya existe', async () => {
  await pc.goto(APP + '/liga/sesion/nueva?n=1&fecha=2026-12-09');
  await pc.getByText(/Ya existe la sesión 1/).first().waitFor({ timeout: 10000 });
  await pc.getByRole('button', { name: 'Guardar', exact: true }).click();
  await pc.getByText(/ábrela para completarla/).first().waitFor({ timeout: 5000 });
}, pc);

await step('el docente solo ve Sesiones e Historial y no puede cambiar la asistencia', async () => {
  await pt.goto(APP + '/liga/admin');
  await pt.getByRole('button', { name: 'Sesiones', exact: true }).waitFor({ timeout: 15000 });
  if (await pt.getByRole('button', { name: 'Inscripciones', exact: true }).count()) throw new Error('el docente ve Inscripciones');
  await pt.locator('a.teamcard', { hasText: 'Sesión 1' }).click();
  await pt.getByRole('heading', { name: 'Sesión 1' }).waitFor({ timeout: 10000 });
  if (!(await pt.locator('.raffle-pool input').first().isDisabled())) throw new Error('el docente puede cambiar la asistencia');
  if (!(await pt.getByLabel('Fecha de la sesión').isDisabled())) throw new Error('el docente puede cambiar la fecha');
  if (await pt.getByLabel('Nota de Beto').isDisabled()) throw new Error('el docente no puede calificar');
}, pt);
await step('el docente corrige una nota con motivo; queda pendiente de validación', async () => {
  await pt.getByLabel('Nota de Beto').selectOption('4');
  await pt.getByRole('button', { name: 'Guardar corrección de notas' }).click();
  await pt.getByText('⚠️ Escribe el motivo de la corrección').waitFor({ timeout: 5000 });
  await pt.getByLabel('Motivo de la corrección').fill('Error de registro: la nota de Beto era 4');
  await pt.getByRole('button', { name: 'Guardar corrección de notas' }).click();
  await pt.getByText(/El administrador debe validarla/).waitFor({ timeout: 10000 });
}, pt);
await step('hasta que el administrador valida, la clasificación pública NO cambia', async () => {
  await pb.goto(APP + '/liga');
  const rows = await waitRow(pb, /^2 Beto 3 1 1 0 5$/);
  if (rows.length !== 2) throw new Error(rows.join(' | '));
  await pc.goto(APP + '/liga/admin');
  await pc.getByText('Sesión 1 corregida').waitFor({ timeout: 10000 });
}, pb);
await step('el administrador valida y la clasificación se actualiza (Formación 4/60×20 = 1,33)', async () => {
  await pc.getByRole('button', { name: 'Validar y actualizar la clasificación' }).click();
  await pc.getByText('✅ Clasificación actualizada.').waitFor({ timeout: 15000 });
  await pb.goto(APP + '/liga');
  await waitRow(pb, /^2 Beto 3 1,33 1 0 5,33$/);
}, pc);
await step('el historial deja constancia: quién, categoría, valor anterior y nuevo, motivo', async () => {
  await pc.goto(APP + '/liga/admin?t=historial');
  const item = pc.locator('.audititem', { hasText: 'nota del taller' }).filter({ hasText: 'Beto' }).first();
  await item.waitFor({ timeout: 10000 });
  const t = (await item.innerText()).replace(/\s+/g, ' ');
  for (const w of ['corrección', 'Beto', 'Formación', 'Antes: 3', 'Ahora: 4', 'Error de registro', 'Responsable: Docente']) if (!t.includes(w)) throw new Error(`falta "${w}": ${t}`);
  await pc.screenshot({ path: 'tests/e2e/shots/liga-audit.png', fullPage: true });
}, pc);

await step('corregir una asistencia exige motivo; recalcula Constancia y Formación y queda en el historial', async () => {
  await pc.goto(APP + '/liga/admin?t=sesiones');
  await pc.locator('a.teamcard', { hasText: 'Sesión 1' }).click();
  await pc.getByRole('heading', { name: 'Sesión 1' }).waitFor({ timeout: 10000 });
  await pc.locator('.raffle-pool label', { hasText: 'Beto' }).locator('input').uncheck();
  await pc.getByRole('button', { name: 'Guardar corrección' }).click();
  await pc.getByText('⚠️ Escribe el motivo de la corrección').waitFor({ timeout: 5000 });
  await pc.getByLabel('Motivo de la corrección').fill('Beto no asistió realmente a esta sesión');
  await pc.getByRole('button', { name: 'Guardar corrección' }).click();
  await pc.getByText('✅ Guardado.').waitFor({ timeout: 15000 });
  await pb.goto(APP + '/liga');
  const rows = await waitRow(pb, /^2 Beto 0 0 1 0 1$/); // sin asistencia no hay nota de taller
  if (!rows.some((r) => /^1 Ana 3 1,5 2 0 6,5$/.test(r))) throw new Error(rows.join(' | '));
  await pc.goto(APP + '/liga/admin?t=historial');
  const t = (await pc.locator('.audititem', { hasText: 'asistencia' }).filter({ hasText: 'Beto' }).first().innerText()).replace(/\s+/g, ' ');
  if (!t.includes('Constancia') || !t.includes('Antes: sí') || !t.includes('Ahora: no') || !t.includes('Responsable: Jesus')) throw new Error(t);
}, pc);

await step('ajuste manual: se distingue de lo calculado, exige motivo y no pasa el máximo', async () => {
  await pc.goto(APP + '/liga/admin?t=ajustes');
  await pc.getByLabel('Jugador del ajuste').selectOption({ label: 'Beto' });
  await pc.getByLabel('Categoría del ajuste').selectOption('formacion');
  await pc.getByLabel('Puntos del ajuste').fill('25');
  await pc.getByText(/Pasaría el máximo de Formación \(20\)/).first().waitFor({ timeout: 5000 });
  await pc.getByLabel('Motivo del ajuste').fill('Intento de pasarse del tope');
  await pc.getByRole('button', { name: 'Registrar ajuste' }).click();
  await pc.getByText(/Pasaría el máximo/).first().waitFor({ timeout: 5000 });
  await pc.getByLabel('Categoría del ajuste').selectOption('constancia');
  await pc.getByLabel('Puntos del ajuste').fill('3');
  await pc.getByLabel('Motivo del ajuste').fill('');
  await pc.getByRole('button', { name: 'Registrar ajuste' }).click();
  await pc.getByText('⚠️ El motivo es obligatorio').waitFor({ timeout: 5000 });
  await pc.getByLabel('Motivo del ajuste').fill('Asistió, pero no se anotó en la lista');
  await pc.getByRole('button', { name: 'Registrar ajuste' }).click();
  await pc.getByText('✅ Ajuste registrado y clasificación actualizada.').waitFor({ timeout: 15000 });
  await pb.goto(APP + '/liga');
  await waitRow(pb, /^2 Beto 3 0 1 0 4$/);
  await pb.getByText('Ajuste manual: +3').waitFor({ timeout: 8000 });
  await pb.getByText('Ver el detalle').click();
  await pb.getByText('Asistió, pero no se anotó en la lista').waitFor({ timeout: 5000 });
  await pb.screenshot({ path: 'tests/e2e/shots/liga-manual.png', fullPage: true });
  await pc.goto(APP + '/liga/admin?t=ajustes');
  await pc.locator('.manual-tag', { hasText: '+3' }).first().waitFor({ timeout: 8000 });
}, pc);

await step('Checkpoints: se registra el League Challenge, se publica y suma 2 puntos al primero', async () => {
  await pc.goto(APP + '/liga/admin?t=checkpoints');
  await pc.getByLabel('Estado de League Cup').selectOption('jugado');
  await pc.getByLabel('Publicar League Cup').check();
  await pc.getByLabel('Guardar League Cup').click();
  await pc.getByText('⚠️ Está marcado como jugado pero no tiene resultados.').waitFor({ timeout: 5000 });
  await pc.reload();
  await tab(pc, 'Checkpoints');
  await pc.getByLabel('Estado de League Challenge de diciembre').selectOption('jugado');
  await pc.getByLabel('Agregar inscrito').selectOption({ label: 'Ana' });
  await pc.getByRole('button', { name: 'Agregar', exact: true }).click();
  await pc.getByLabel('Publicar League Challenge de diciembre').check();
  await pc.getByLabel('Guardar League Challenge de diciembre').click();
  await pc.getByText('✅ Guardado.').first().waitFor({ timeout: 15000 });
  await pa.goto(APP + '/liga');
  await waitRow(pa, /^1 Ana 3 1,5 2 2 8,5$/);
}, pc);

await step('los retos especiales no dan puntos y todos los ven', async () => {
  await pc.goto(APP + '/liga/retos');
  await pc.getByText(/Prueba piloto/).waitFor({ timeout: 8000 });
  await pc.getByRole('button', { name: '+ Nuevo reto' }).click();
  await pc.getByLabel('Nombre del reto').fill('Reto Eléctrico');
  await pc.getByLabel('Pokémon del reto').fill('Pikachu, Raichu');
  await pc.getByLabel('Condiciones del reto').fill('Solo tipo eléctrico, Liga Super.');
  await pc.getByLabel('Agregar participante').selectOption({ label: 'Ana' });
  await pc.getByRole('button', { name: 'Agregar', exact: true }).click();
  await pc.getByLabel('Resultado de Ana').fill('3 victorias');
  await pc.getByRole('button', { name: 'Guardar reto' }).click();
  await pc.getByText('Reto Eléctrico').first().waitFor({ timeout: 8000 });
  await pa.goto(APP + '/liga/retos');
  await pa.getByText('Reto Eléctrico').waitFor({ timeout: 10000 });
  await pa.getByText('3 victorias').waitFor({ timeout: 3000 });
  await pa.goto(APP + '/liga');
  await waitRow(pa, /^1 Ana 3 1,5 2 2 8,5$/); // sin cambios
}, pc);

await step('desglose de la nota por los 5 aspectos; "pendiente de validación" no cuenta como oficial', async () => {
  await pc.goto(APP + '/liga/sesion/nueva?n=2&fecha=2026-12-16');
  await pc.getByRole('heading', { name: 'Nueva sesión' }).waitFor({ timeout: 8000 });
  await pc.locator('.raffle-pool label', { hasText: 'Ana' }).locator('input').check();
  await pc.getByLabel('Desglose de Ana').click();
  for (const [a, v] of [['Comprensión del tema', '1'], ['Atención y participación', '1'], ['Identificación de situaciones', '1'], ['Toma de decisiones', '0.5']]) await pc.getByLabel(`${a} de Ana`).selectOption(v);
  if ((await pc.getByLabel('Nota de Ana').inputValue()) !== '3.5') throw new Error('la nota no es la suma del desglose: ' + (await pc.getByLabel('Nota de Ana').inputValue()));
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText(/No se puede publicar: Marca el torneo semanal como jugado o cancelado/).waitFor({ timeout: 5000 });
  await pc.getByLabel('Evidencia de participación').fill('Lista de asistencia en papel del 16 de diciembre');
  await pc.getByRole('button', { name: 'Enviar a validación' }).click();
  await pc.getByText('✅ Guardado.').waitFor({ timeout: 15000 });
  await pc.locator('.pill', { hasText: 'Pendiente de validación' }).first().waitFor({ timeout: 5000 });
  await pa.goto(APP + '/liga');
  await waitRow(pa, /^1 Ana 3 1,5 2 2 8,5$/); // la sesión 2 pendiente NO suma
  await pc.goto(APP + '/liga/sesion/nueva?n=3&fecha=2026-12-23');
  await pc.getByRole('button', { name: 'Publicar' }).click();
  await pc.getByText(/No se puede publicar: No hay ningún asistente registrado/).waitFor({ timeout: 5000 });
}, pc);
await step('un jugador no entra a la administración y un no inscrito lo ve en su pantalla', async () => {
  await pa.goto(APP + '/liga/admin');
  await pa.getByText(/solo para el equipo/).waitFor({ timeout: 10000 });
  await px.goto(APP + '/liga');
  // un usuario no inscrito ve la invitación a inscribirse (y no aparece en la clasificación)
  await px.getByText('¿Deseas participar oficialmente en la Segunda Temporada de GoBaqSquad Academy?').waitFor({ timeout: 10000 });
}, pa);
await step('el coach principal asigna el rol de docente desde el panel', async () => {
  await pc.goto(APP + '/coach');
  const row = pc.locator('.userrow', { hasText: 'Xavi' });
  await row.getByRole('button', { name: 'Hacer docente' }).click();
  await row.locator('.pill', { hasText: 'Docente' }).waitFor({ timeout: 10000 });
  await row.getByRole('button', { name: 'Quitar docente' }).waitFor({ timeout: 5000 });
}, pc);

console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 8) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

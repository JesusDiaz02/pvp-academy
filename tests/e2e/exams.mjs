// Exámenes y puntos: reglas de Firestore + recorrido completo (crear, responder, calificar, cerrar, tabla).
import { APP, OWNER, chromium, del, expect, get, mkUser, openAs, put, resetEmulators, results, step } from './lib.mjs';

await resetEmulators();
const C = await mkUser('Jesus', OWNER);
const A = await mkUser('Ana', 'ana-uid');
const B = await mkUser('Beto', 'beto-uid');
const X = await mkUser('Xavi', 'xavi-uid');
await put('owner', 'admins/' + OWNER, { name: 'Jesús (coach)' });
for (const u of [C, A, B, X]) await put('owner', 'users/' + u.uid, { uid: u.uid, name: u.name, email: u.email, nickname: u.name, trainerCode: '111122223333' });

// ---------------------------------------------------------------- reglas
console.log('--- reglas: periodos y exámenes');
const exam = (status, extra = {}) => ({
  title: 'Examen reglas', periodId: 'p1', status, maxPoints: 3, reveal: true, createdBy: C.uid, createdAt: 1,
  questions: [{ id: 'q1', type: 'mc', text: '¿Cuál?', points: 3, options: ['a', 'b'] }], ...extra,
});
expect('alumna NO crea periodo', await put(A, 'periods/p1', { name: 'x', status: 'abierto', publicTable: false, createdAt: 1 }), 403);
expect('coach crea periodo', await put(C, 'periods/p1', { name: 'Periodo 1', status: 'abierto', publicTable: false, createdAt: 1 }), 200);
expect('alumna lee el periodo', await get(A, 'periods/p1'), 200);
expect('alumna NO modifica el periodo', await put(A, 'periods/p1', { publicTable: true }, ['publicTable']), 403);
expect('alumna NO crea examen', await put(A, 'exams/e1', exam('abierto')), 403);
expect('coach crea examen (borrador)', await put(C, 'exams/e1', exam('borrador')), 200);
expect('coach guarda las respuestas correctas', await put(C, 'exams/e1/private/key', { keys: { q1: { correct: 1 } } }), 200);
expect('borrador: alumna NO lo lee', await get(A, 'exams/e1'), 403);
expect('borrador: alumna NO entrega', await put(A, 'exams/e1/attempts/' + A.uid, { uid: A.uid, name: 'Ana', answers: { q1: 1 }, submittedAt: 1 }), 403);
expect('coach abre el examen', await put(C, 'exams/e1', { status: 'abierto' }, ['status']), 200);
expect('abierto: alumna lo lee', await get(A, 'exams/e1'), 200);
expect('abierto: alumna NO lee las respuestas correctas', await get(A, 'exams/e1/private/key'), 403);
expect('alumna NO modifica el examen', await put(A, 'exams/e1', { title: 'hack' }, ['title']), 403);

console.log('--- reglas: entregas');
const attempt = (u, extra = {}) => ({ uid: u.uid, name: u.name, answers: { q1: 1 }, submittedAt: 1, ...extra });
expect('alumna entrega su examen', await put(A, 'exams/e1/attempts/' + A.uid, attempt(A)), 200);
expect('alumna NO la edita (una sola entrega)', await put(A, 'exams/e1/attempts/' + A.uid, attempt(A, { answers: { q1: 0 } })), 403);
expect('NO entrega a nombre de otro', await put(A, 'exams/e1/attempts/' + B.uid, attempt(B)), 403);
expect('NO se pone calificación al entregar', await put(B, 'exams/e1/attempts/' + B.uid, attempt(B, { scores: { q1: 3 } })), 403);
expect('Beto entrega', await put(B, 'exams/e1/attempts/' + B.uid, attempt(B)), 200);
expect('alumna lee su entrega', await get(A, 'exams/e1/attempts/' + A.uid), 200);
expect('alumna NO lee la entrega de otra', await get(B, 'exams/e1/attempts/' + A.uid), 403);
expect('coach lee las entregas', await get(C, 'exams/e1/attempts/' + A.uid), 200);

console.log('--- reglas: calificaciones y cierre');
const grade = (u, total) => ({ uid: u.uid, scores: { q1: total }, comments: {}, feedback: '', total, graded: true, gradedAt: 1 });
expect('alumna NO escribe su calificación', await put(A, 'exams/e1/grades/' + A.uid, grade(A, 3)), 403);
expect('coach califica a Ana', await put(C, 'exams/e1/grades/' + A.uid, grade(A, 3)), 200);
expect('coach califica a Beto', await put(C, 'exams/e1/grades/' + B.uid, grade(B, 0)), 200);
expect('abierto: alumna NO ve su calificación', await get(A, 'exams/e1/grades/' + A.uid), 403);
expect('coach cierra el examen', await put(C, 'exams/e1', { status: 'cerrado' }, ['status']), 200);
expect('cerrado: alumna ve su calificación', await get(A, 'exams/e1/grades/' + A.uid), 200);
expect('cerrado: alumna NO ve la de otro', await get(A, 'exams/e1/grades/' + B.uid), 403);
expect('cerrado: alumna ve las respuestas correctas', await get(A, 'exams/e1/private/key'), 200);
expect('cerrado: ya no se puede entregar', await put(X, 'exams/e1/attempts/' + X.uid, attempt(X)), 403);
expect('cerrado: alumna NO modifica su calificación', await put(A, 'exams/e1/grades/' + A.uid, grade(A, 99)), 403);
await put(C, 'exams/e2', exam('cerrado', { reveal: false }));
await put(C, 'exams/e2/private/key', { keys: { q1: { correct: 1 } } });
expect('cerrado sin "mostrar respuestas": alumna NO las ve', await get(A, 'exams/e2/private/key'), 403);
expect('cerrado sin "mostrar respuestas": coach sí', await get(C, 'exams/e2/private/key'), 200);

console.log('--- reglas: tabla de puntos');
const standing = (u, total) => ({ uid: u.uid, name: u.name, total, byExam: { e1: total }, updatedAt: 1 });
expect('alumna NO escribe puntos', await put(A, 'periods/p1/standings/' + A.uid, standing(A, 99)), 403);
expect('coach escribe los puntos', await put(C, 'periods/p1/standings/' + A.uid, standing(A, 3)), 200);
await put(C, 'periods/p1/standings/' + B.uid, standing(B, 0));
expect('alumna lee sus puntos', await get(A, 'periods/p1/standings/' + A.uid), 200);
expect('tabla privada: alumna NO ve los de otro', await get(A, 'periods/p1/standings/' + B.uid), 403);
expect('coach publica la tabla', await put(C, 'periods/p1', { publicTable: true }, ['publicTable']), 200);
expect('tabla pública: alumna ve los de otro', await get(A, 'periods/p1/standings/' + B.uid), 200);
expect('tabla pública: alumna NO escribe', await put(A, 'periods/p1/standings/' + B.uid, standing(B, 50)), 403);
for (const path of ['exams/e1/attempts/' + A.uid, 'exams/e1/attempts/' + B.uid, 'exams/e1/grades/' + A.uid, 'exams/e1/grades/' + B.uid, 'exams/e1/private/key', 'exams/e1', 'exams/e2/private/key', 'exams/e2']) await del('owner', path);
for (const path of ['periods/p1/standings/' + A.uid, 'periods/p1/standings/' + B.uid, 'periods/p1']) await del('owner', path);

// ---------------------------------------------------------------- interfaz
console.log('--- interfaz');
const browser = await chromium.launch();
const errs = [];
const pc = await openAs(browser, C, errs);
const pa = await openAs(browser, A, errs);
const pb = await openAs(browser, B, errs);
const px = await openAs(browser, X, errs);
let examUrl;

await step('Inicio de PvP tiene "Exámenes" y entra', async () => {
  await pc.goto(APP + '/pvp');
  await pc.getByRole('link', { name: /Exámenes/ }).first().click();
  await pc.getByRole('heading', { name: 'Exámenes' }).waitFor({ timeout: 8000 });
  await pc.screenshot({ path: 'tests/e2e/shots/exams-nav.png' });
}, pc);
await step('el editor avisa lo que falta', async () => {
  await pc.goto(APP + '/examenes/nuevo');
  await pc.getByRole('button', { name: 'Guardar y abrir examen' }).click();
  await pc.getByText('Ponle un título al examen.').waitFor({ timeout: 5000 });
}, pc);
await step('coach crea el periodo y el examen con 4 tipos de pregunta', async () => {
  await pc.getByPlaceholder(/Título/).fill('Examen de prueba');
  await pc.getByPlaceholder('…o crea un periodo nuevo').fill('Temporada test');
  await pc.getByRole('button', { name: 'Crear', exact: true }).click();
  await pc.locator('select option', { hasText: 'Temporada test' }).waitFor({ state: 'attached', timeout: 8000 });
  await pc.getByRole('button', { name: '+ Opción múltiple' }).click();
  await pc.getByRole('button', { name: '+ Verdadero / falso' }).click();
  await pc.getByRole('button', { name: '+ Respuesta corta' }).click();
  await pc.getByRole('button', { name: '+ Desarrollo' }).click();
  await pc.getByLabel('Enunciado de la pregunta 1').fill('¿Qué tipo es súper eficaz contra Planta?');
  await pc.getByLabel('Puntos de la pregunta 1').fill('2');
  await pc.getByLabel('Texto de la opción 1 de la pregunta 1').fill('Agua');
  await pc.getByLabel('Texto de la opción 2 de la pregunta 1').fill('Fuego');
  await pc.getByLabel('Texto de la opción 3 de la pregunta 1').fill('Tierra');
  await pc.getByLabel('Opción 2 es la correcta').check();
  await pc.getByLabel('Enunciado de la pregunta 2').fill('Hada resiste a Dragón.');
  await pc.getByRole('radio', { name: 'Verdadero' }).check();
  await pc.getByLabel('Enunciado de la pregunta 3').fill('Escribe un tipo débil a Hielo.');
  await pc.getByLabel('Puntos de la pregunta 3').fill('2');
  await pc.getByLabel('Respuestas aceptadas de la pregunta 3').fill('Fuego\nfire');
  await pc.getByLabel('Enunciado de la pregunta 4').fill('Explica por qué Acero es un buen tipo defensivo.');
  await pc.getByLabel('Puntos de la pregunta 4').fill('5');
  await pc.getByText('4 preguntas · 10 puntos en total').waitFor({ timeout: 3000 });
  await pc.screenshot({ path: 'tests/e2e/shots/exams-editor.png', fullPage: true });
  await pc.getByRole('button', { name: 'Guardar y abrir examen' }).click();
  await pc.waitForURL(/\/examenes\/[^/]+$/, { timeout: 10000 });
  await pc.locator('.pill', { hasText: 'Abierto' }).waitFor({ timeout: 8000 });
  examUrl = pc.url();
}, pc);
await step('alumna ve el examen pendiente, lo responde y lo envía', async () => {
  await pa.goto(APP + '/examenes');
  await pa.getByText('Para presentar').waitFor({ timeout: 10000 });
  await pa.getByText('Pendiente: aún no lo presentas').waitFor({ timeout: 5000 });
  await pa.getByText('Examen de prueba').click();
  await pa.getByRole('radio', { name: 'Fuego' }).check();
  await pa.getByRole('radio', { name: 'Verdadero' }).check();
  await pa.getByLabel('Respuesta 3').fill('FUEGO');
  await pa.getByLabel('Respuesta 4').fill('Resiste muchos tipos y casi no tiene debilidades.');
  await pa.screenshot({ path: 'tests/e2e/shots/exams-take.png', fullPage: true });
  await pa.getByRole('button', { name: 'Enviar examen' }).click();
  await pa.getByText('Examen enviado').waitFor({ timeout: 8000 });
}, pa);
await step('lo respondido se conserva si se recarga a medias', async () => {
  await pb.goto(examUrl);
  await pb.getByRole('radio', { name: 'Agua' }).check();
  await pb.reload();
  if (!(await pb.getByRole('radio', { name: 'Agua' }).isChecked())) throw new Error('se perdió la respuesta');
}, pb);
await step('Beto responde (mal) y envía', async () => {
  await pb.getByRole('radio', { name: 'Falso' }).check();
  await pb.getByLabel('Respuesta 3').fill('agua');
  await pb.getByLabel('Respuesta 4').fill('Porque sí.');
  await pb.getByRole('button', { name: 'Enviar examen' }).click();
  await pb.getByText('Examen enviado').waitFor({ timeout: 8000 });
}, pb);
await step('alumna NO ve su nota mientras está abierto', async () => {
  await pa.reload();
  await pa.getByText('Examen enviado').waitFor({ timeout: 8000 });
  if (await pa.locator('.result-head').count()) throw new Error('ve la nota');
}, pa);
await step('coach ve las entregas y quién falta; no puede editar con entregas', async () => {
  await pc.reload();
  await pc.getByText('Entregas (2)').waitFor({ timeout: 8000 });
  await pc.getByText(/Sin entregar \(1\): Xavi/).waitFor({ timeout: 8000 });
  if (await pc.getByRole('link', { name: 'Editar' }).count()) throw new Error('puede editar con entregas');
}, pc);
await step('califica a Ana: lo automático ya viene puesto', async () => {
  await pc.locator('.entryrow', { hasText: 'Ana' }).getByRole('link', { name: 'Calificar' }).click();
  await pc.getByText('Calificada automáticamente.').first().waitFor({ timeout: 8000 });
  const v = async (n) => pc.getByLabel(`Puntos de la pregunta ${n}`).inputValue();
  if ((await v(1)) !== '2' || (await v(2)) !== '1' || (await v(3)) !== '2') throw new Error(`auto: ${await v(1)}, ${await v(2)}, ${await v(3)}`);
  if ((await v(4)) !== '') throw new Error('el desarrollo no debería venir calificado');
  await pc.getByText('✍️ La calificas tú.').waitFor({ timeout: 3000 });
  await pc.getByLabel('Puntos de la pregunta 4').fill('4');
  await pc.getByLabel('Comentario de la pregunta 4').fill('Buen análisis');
  await pc.getByRole('button', { name: 'Guardar calificación' }).click();
}, pc);
await step('pasa a Beto: la respuesta corta que no coincide pide revisión', async () => {
  await pc.getByRole('heading', { name: 'Beto' }).waitFor({ timeout: 8000 });
  await pc.getByText(/No coincide con las respuestas aceptadas/).waitFor({ timeout: 5000 });
  await pc.getByLabel('Puntos de la pregunta 4').fill('2');
  await pc.getByRole('button', { name: 'Guardar calificación' }).click();
  await pc.waitForURL(/\/examenes\/[^/]+$/, { timeout: 8000 });
  await pc.locator('.entryrow', { hasText: 'Ana' }).getByText('9 / 10').waitFor({ timeout: 8000 });
  await pc.locator('.entryrow', { hasText: 'Beto' }).getByText('2 / 10').waitFor({ timeout: 8000 });
}, pc);
await step('coach cierra el examen', async () => {
  await pc.getByRole('button', { name: '🏁 Cerrar examen' }).click();
  await pc.locator('.pill', { hasText: 'Cerrado' }).first().waitFor({ timeout: 10000 });
}, pc);
await step('alumna ve su nota, las correctas y el comentario', async () => {
  await pa.goto(APP + '/examenes');
  await pa.getByText(/Tu nota:/).waitFor({ timeout: 10000 });
  await pa.getByText('Examen de prueba').click();
  await pa.getByText('9 / 10').first().waitFor({ timeout: 8000 });
  await pa.getByText('Buen análisis').waitFor({ timeout: 5000 });
  await pa.getByText('Fuego').first().waitFor();
  await pa.getByText(/Correcta:/).first().waitFor({ timeout: 5000 });
  await pa.screenshot({ path: 'tests/e2e/shots/exams-result.png', fullPage: true });
}, pa);
await step('Beto ve su nota baja; Xavi aparece como no presentado', async () => {
  await pb.goto(APP + '/examenes');
  await pb.getByText(/Tu nota:/).waitFor({ timeout: 10000 });
  await px.goto(APP + '/examenes');
  await px.getByText('No presentado (0 puntos)').waitFor({ timeout: 10000 });
}, pb);
await step('tabla del coach: orden por puntos y candado', async () => {
  await pc.goto(APP + '/examenes?t=puntos');
  await pc.locator('.standings-list li').first().waitFor({ timeout: 10000 });
  const rows = await pc.locator('.standings-list li').allInnerTexts();
  const norm = rows.map((r) => r.replace(/\s+/g, ' ').trim());
  if (!/^1 Ana 9/.test(norm[0]) || !/^2 Beto 2/.test(norm[1]) || !/^3 Xavi 0/.test(norm[2])) throw new Error(norm.join(' | '));
  await pc.getByText(/Solo tú ves esta tabla/).waitFor({ timeout: 3000 });
  await pc.locator('.standrow', { hasText: 'Ana' }).click();
  await pc.getByText('Examen de prueba:').waitFor({ timeout: 3000 });
  await pc.screenshot({ path: 'tests/e2e/shots/exams-standings.png', fullPage: true });
}, pc);
await step('alumna solo ve sus puntos (tabla privada)', async () => {
  await pa.goto(APP + '/examenes?t=puntos');
  await pa.getByText(/Mis puntos/).waitFor({ timeout: 10000 });
  await pa.getByText('9 pts').waitFor({ timeout: 5000 });
  if (await pa.getByText('Beto').count()) throw new Error('ve a otro alumno');
}, pa);
await step('el coach publica la tabla y la alumna la ve completa en vivo', async () => {
  await pc.getByLabel('Tabla visible para los alumnos').check();
  await pa.waitForFunction(() => document.querySelectorAll('.standings-list li').length === 3, null, { timeout: 10000 });
  const t = (await pa.locator('.standings-list').innerText()).replace(/\s+/g, ' ');
  if (!/Ana/.test(t) || !/Beto/.test(t) || !/Xavi/.test(t)) throw new Error(t);
  await pa.screenshot({ path: 'tests/e2e/shots/exams-public.png', fullPage: true });
}, pa);
await step('reabrir el examen quita sus puntos de la tabla y oculta la nota', async () => {
  await pc.goto(examUrl);
  await pc.getByRole('button', { name: 'Reabrir' }).click();
  await pc.locator('.pill', { hasText: 'Abierto' }).first().waitFor({ timeout: 10000 });
  await pc.goto(APP + '/examenes?t=puntos');
  await pc.locator('.standings-list li').first().waitFor({ timeout: 10000 });
  const t = (await pc.locator('.standings-list').innerText()).replace(/\s+/g, ' ');
  if (/ 9 /.test(t) || / 9$/.test(t)) throw new Error('siguen los puntos: ' + t);
  await pa.goto(examUrl);
  await pa.getByText('Examen enviado').waitFor({ timeout: 10000 });
}, pc);
await step('coach borra el examen', async () => {
  await pc.goto(examUrl);
  await pc.getByRole('button', { name: 'Borrar', exact: true }).click();
  await pc.waitForURL(/\/examenes$/, { timeout: 10000 });
  await pc.getByText('Todavía no hay exámenes').waitFor({ timeout: 8000 });
}, pc);
console.log('errores de consola:', errs.length ? [...new Set(errs)].slice(0, 10) : 'ninguno');
await browser.close();
console.log(`\nRESULTADO: ${results.pass} OK, ${results.fail} FAIL`);
process.exit(results.fail ? 1 : 0);

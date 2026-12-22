// Reglas de puntuación de la Segunda Temporada (src/lib/season.ts). Correr con: npm run test:unit
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../../src/lib/season.ts';

const P = (n) => Array.from({ length: n }, (_, i) => ({ uid: `u${i + 1}`, name: `Jugador ${i + 1}` }));
const row = (rows, uid) => rows.find((r) => r.uid === uid);

/** 12 sesiones publicadas; `att(i)` = quiénes asistieron, `grade(i, uid)` = su nota, `weekly(i)` = torneo. */
function season({ players = P(1), att = () => players.map((p) => p.uid), grade = () => undefined, weekly = () => ({ status: 'cancelado', entries: [] }), n = 12, status = 'publicada' } = {}) {
  return Array.from({ length: n }, (_, i) => {
    const attendees = att(i + 1);
    const grades = {};
    for (const uid of attendees) { const g = grade(i + 1, uid); if (g !== undefined) grades[uid] = g; }
    return { id: `s${i + 1}`, number: i + 1, date: `2026-12-${String(i + 1).padStart(2, '0')}`, status, attendance: Object.fromEntries(players.map((p) => [p.uid, attendees.includes(p.uid)])), grades, weekly: weekly(i + 1) };
  });
}
const calc = (o) => S.computeSeason({ players: o.players ?? P(1), sessions: o.sessions ?? [], checkpoints: o.checkpoints ?? [], adjustments: o.adjustments ?? [] });

test('1. 12 asistencias = 40 puntos de Constancia', () => {
  assert.equal(S.constanciaOf(12), 40); // 36 + 4 de bono
  const { rows } = calc({ sessions: season() });
  assert.equal(row(rows, 'u1').categories.constancia.final, 40);
  assert.equal(row(rows, 'u1').detail.fullAttendanceBonus, true);
});

test('2. 8 asistencias = 24 puntos; sin asistir no resta; 11 no lleva el bono', () => {
  assert.equal(S.constanciaOf(8), 24);
  const { rows } = calc({ sessions: season({ att: (n) => (n <= 8 ? ['u1'] : []) }) });
  assert.equal(row(rows, 'u1').categories.constancia.final, 24);
  assert.equal(S.constanciaOf(0), 0);
  assert.equal(S.constanciaOf(11), 33);
  assert.equal(S.constanciaOf(12), 40);
});

test('3. 12 talleres con nota 5 = 20 puntos de Formación', () => {
  assert.equal(S.formacionOf(Array(12).fill(5)), 20);
  const { rows } = calc({ sessions: season({ grade: () => 5 }) });
  assert.equal(row(rows, 'u1').categories.formacion.final, 20);
});

test('4. 12 talleres con nota 3 = 12 puntos de Formación', () => {
  assert.equal(S.formacionOf(Array(12).fill(3)), 12);
  const { rows } = calc({ sessions: season({ grade: () => 3 }) });
  assert.equal(row(rows, 'u1').categories.formacion.final, 12);
});

test('Formación: tabla de referencia, divisor fijo de 60 y notas permitidas', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(S.gradeReference), [0, 0.33, 0.67, 1, 1.33, 1.67]);
  assert.equal(S.formacionOf([5, 5, 5]), 5); // 15 / 60 × 20: las notas que faltan cuentan 0
  assert.equal(S.formacionOf([4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5]), 18);
  for (const g of [0, 0.5, 1, 4.5, 5]) assert.ok(S.validGrade(g), `${g} debería ser válida`);
  for (const g of [-0.5, 5.5, 4.3, NaN, '4', null]) assert.ok(!S.validGrade(g), `${g} no debería ser válida`);
});

test('Formación: una nota de quien no asistió no cuenta, y un jugador competitivo con poco taller lo refleja', () => {
  const players = P(2);
  const sessions = season({ players, att: () => ['u1', 'u2'], grade: (n, uid) => (uid === 'u1' ? 5 : 1) });
  sessions[0].grades.u2 = 5; // intento de nota alta... (asistió, pero sigue siendo su nota ordinaria)
  const { rows } = S.computeSeason({ players, sessions, checkpoints: [] });
  assert.equal(row(rows, 'u1').categories.formacion.final, 20);
  assert.equal(row(rows, 'u2').categories.formacion.final, round(((5 + 11) / 60) * 20));
  // nota de un ausente: se ignora
  const abs = season({ players, att: () => ['u1'], grade: () => 5 });
  abs[0].grades.u2 = 5;
  assert.equal(row(S.computeSeason({ players, sessions: abs, checkpoints: [] }).rows, 'u2').categories.formacion.final, 0);
});
const round = (x) => Math.round(x * 100) / 100;

test('5. Competencia: cuenta los 10 mejores de 12 torneos y deja los demás en el historial', () => {
  const mps = [1, 3, 0, 2, 3, 1, 0, 2, 3, 1, 2, 0];
  const position = (mp) => ({ 3: 1, 2: 2, 1: 3, 0: 4 })[mp];
  const sessions = season({ weekly: (n) => ({ status: 'jugado', entries: [{ uid: 'u1', name: 'Jugador 1', position: position(mps[n - 1]) }, { name: 'Externo', position: 9 }] }) });
  const r = row(calc({ sessions }).rows, 'u1');
  assert.equal(r.detail.tournaments.length, 12); // los descartados permanecen
  assert.equal(r.detail.tournaments.filter((t) => t.counted).length, 10);
  assert.equal(r.categories.competencia.final, 18); // 3+3+3+2+2+2+1+1+1+0
  assert.ok(r.detail.tournaments.filter((t) => !t.counted).every((t) => t.mp === 0), 'los descartados son los peores');
});

test('5b. Competencia: 12 primeros lugares = 30 (el tope); y no se inventan torneos que no jugó', () => {
  const win = season({ weekly: () => ({ status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] }) });
  assert.equal(row(calc({ sessions: win }).rows, 'u1').categories.competencia.final, 30);
  // solo jugó 8 de 12 torneos: se suman esos 8, sin completar con ceros inventados
  const eight = season({ weekly: (n) => ({ status: 'jugado', entries: n <= 8 ? [{ uid: 'u1', name: 'J1', position: 2 }] : [{ name: 'Otro', position: 1 }] }) });
  const r = row(calc({ sessions: eight }).rows, 'u1');
  assert.equal(r.detail.tournaments.length, 8);
  assert.equal(r.categories.competencia.final, 16);
  // torneos cancelados y sesiones no publicadas no cuentan
  const mixed = season({ weekly: () => ({ status: 'cancelado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] }) });
  assert.equal(row(calc({ sessions: mixed }).rows, 'u1').categories.competencia.final, 0);
  const draft = season({ status: 'borrador', weekly: () => ({ status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] }) });
  assert.equal(row(calc({ sessions: draft }).rows, 'u1').categories.competencia.final, 0);
  assert.equal(row(calc({ sessions: draft }).rows, 'u1').categories.constancia.final, 0, 'lo pendiente no es oficial');
});

test('Match Points por puesto: 3, 2, 1 y 0 del 4.º en adelante', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 20].map(S.matchPointsOf), [3, 2, 1, 0, 0, 0]);
  assert.deepEqual([1, 2, 3].map(S.challengePointsOf), [2, 1, 0]);
  assert.deepEqual([1, 2, 3, 4, 5].map(S.cupPointsOf), [4, 3, 2, 1, 0]);
});

const cp = (id, type, position, extra = {}) => ({ id, type, label: id, published: true, status: 'jugado', entries: position ? [{ uid: 'u1', name: 'J1', position }] : [], ...extra });

test('6. Primer lugar en los 3 Challenges y en la League Cup = 10 puntos', () => {
  const checkpoints = [cp('c1', 'challenge', 1), cp('c2', 'challenge', 1), cp('c3', 'challenge', 1), cp('cup', 'cup', 1)];
  const r = row(calc({ checkpoints }).rows, 'u1');
  assert.equal(r.categories.checkpoints.final, 10);
  assert.equal(r.detail.cupBest, 1);
});

test('Checkpoints: segundo lugar, topes (6 y 4) y solo lo publicado', () => {
  const r2 = row(calc({ checkpoints: [cp('c1', 'challenge', 2), cp('c2', 'challenge', 3), cp('cup', 'cup', 2)] }).rows, 'u1');
  assert.equal(r2.categories.checkpoints.final, 1 + 0 + 3);
  const draft = row(calc({ checkpoints: [cp('c1', 'challenge', 1, { published: false })] }).rows, 'u1');
  assert.equal(draft.categories.checkpoints.final, 0);
  const cancelled = row(calc({ checkpoints: [cp('c1', 'challenge', 1, { status: 'cancelado' })] }).rows, 'u1');
  assert.equal(cancelled.categories.checkpoints.final, 0);
  // aunque hubiera más Challenges, el máximo acumulable es 6
  const many = row(calc({ checkpoints: [cp('a', 'challenge', 1), cp('b', 'challenge', 1), cp('c', 'challenge', 1), cp('d', 'challenge', 1)] }).rows, 'u1');
  assert.equal(many.categories.checkpoints.final, 6);
});

test('7. El total nunca pasa de 100, ni con ajustes manuales', () => {
  const players = P(1);
  const sessions = season({ players, grade: () => 5, weekly: () => ({ status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] }) });
  const checkpoints = [cp('c1', 'challenge', 1), cp('c2', 'challenge', 1), cp('c3', 'challenge', 1), cp('cup', 'cup', 1)];
  const max = row(calc({ players, sessions, checkpoints }).rows, 'u1');
  assert.equal(max.total, 100);
  const padded = row(calc({ players, sessions, checkpoints, adjustments: CATEGORIES.map((category) => ({ uid: 'u1', category, delta: 50, reason: 'x' })) }).rows, 'u1');
  assert.equal(padded.total, 100);
  assert.ok(Object.values(padded.categories).every((c) => c.final <= c.cap && c.clamped));
  const neg = row(calc({ adjustments: [{ uid: 'u1', category: 'constancia', delta: -10, reason: 'x' }] }).rows, 'u1');
  assert.equal(neg.categories.constancia.final, 0);
});
const CATEGORIES = S.CATEGORIES;

test('12. Un participante externo no recibe puntos de la liga (y ocupa su posición real)', () => {
  const players = P(2); // u1 y u2 inscritos
  const entries = [{ name: 'Visitante', position: 1 }, { uid: 'u1', name: 'Jugador 1', position: 2 }, { uid: 'zz', name: 'No inscrito', position: 3 }, { uid: 'u2', name: 'Jugador 2', position: 4 }];
  const sessions = season({ players, att: () => ['u1', 'u2'], weekly: () => ({ status: 'jugado', entries }) });
  const checkpoints = [cp('c1', 'challenge', null, { entries })];
  const { rows } = S.computeSeason({ players, sessions, checkpoints });
  assert.equal(rows.length, 2, 'los externos no aparecen en la clasificación');
  assert.equal(row(rows, 'u1').detail.tournaments[0].mp, 2); // posición real: 2.º, aunque un externo fue 1.º
  assert.equal(row(rows, 'u2').detail.tournaments[0].mp, 0);
  assert.equal(row(rows, 'u1').categories.checkpoints.final, 1);
  assert.equal(row(rows, 'u2').categories.checkpoints.final, 0);
});

test('14. Los ajustes manuales se distinguen de lo calculado automáticamente', () => {
  const sessions = season({ att: (n) => (n <= 8 ? ['u1'] : []) });
  const r = row(calc({ sessions, adjustments: [{ uid: 'u1', category: 'constancia', delta: 3, reason: 'Asistió, pero no se anotó' }, { uid: 'u1', category: 'formacion', delta: 2, reason: 'Taller extra' }] }).rows, 'u1');
  assert.deepEqual({ auto: r.categories.constancia.auto, manual: r.categories.constancia.manual, final: r.categories.constancia.final }, { auto: 24, manual: 3, final: 27 });
  assert.deepEqual({ auto: r.categories.formacion.auto, manual: r.categories.formacion.manual, final: r.categories.formacion.final }, { auto: 0, manual: 2, final: 2 });
  assert.equal(r.total, 29);
});

test('Ajustes: validan el tope antes de guardarse', () => {
  assert.deepEqual(S.checkAdjustment(24, 0, 3, 'constancia'), { ok: true, final: 27 });
  assert.equal(S.checkAdjustment(38, 0, 5, 'constancia').ok, false);
  assert.equal(S.checkAdjustment(38, 1, 2, 'constancia').ok, false); // cuenta lo ya ajustado
  assert.equal(S.checkAdjustment(2, 0, -3, 'formacion').ok, false);
  assert.equal(S.checkAdjustment(0, 0, 30, 'competencia').ok, true);
  assert.equal(S.checkAdjustment(0, 0, 31, 'competencia').ok, false);
});

test('13. La clasificación cambia después de una corrección', () => {
  const players = P(2);
  const base = season({ players, att: () => ['u1', 'u2'], grade: (n, uid) => (uid === 'u1' ? 3 : 2) });
  const before = S.computeSeason({ players, sessions: base, checkpoints: [] }).rows;
  assert.equal(before[0].uid, 'u1');
  const fixed = base.map((s) => ({ ...s, grades: { ...s.grades, u2: 5 } })); // se corrige la nota de u2
  const after = S.computeSeason({ players, sessions: fixed, checkpoints: [] }).rows;
  assert.equal(after[0].uid, 'u2');
  assert.equal(row(after, 'u2').categories.formacion.final, 20);
});

test('Desempates: Competencia, luego Formación, luego Constancia; si siguen iguales, comparten puesto', () => {
  const players = P(4);
  const adj = (uid, category, delta) => ({ uid, category, delta, reason: 't' });
  // Los cuatro terminan con 10 puntos, repartidos distinto
  const { rows } = S.computeSeason({
    players, sessions: [], checkpoints: [],
    adjustments: [adj('u1', 'competencia', 5), adj('u1', 'formacion', 5), adj('u2', 'formacion', 6), adj('u2', 'constancia', 4), adj('u3', 'constancia', 10), adj('u4', 'constancia', 10)],
  });
  assert.deepEqual(rows.map((r) => r.total), [10, 10, 10, 10]);
  assert.deepEqual(rows.map((r) => r.uid), ['u1', 'u2', 'u3', 'u4']);
  assert.equal(row(rows, 'u1').rank, 1); // más Competencia
  assert.equal(row(rows, 'u2').rank, 2); // más Formación que u3 y u4
  assert.equal(row(rows, 'u3').rank, 3);
  assert.equal(row(rows, 'u4').rank, 3, 'empate total: comparten puesto');
  assert.equal(row(rows, 'u3').tie, true);
  assert.equal(row(rows, 'u1').tie, false);
  // 3.º criterio: Constancia
  const c = S.computeSeason({ players: P(2), sessions: [], checkpoints: [], adjustments: [adj('u1', 'constancia', 6), adj('u1', 'formacion', 0), adj('u2', 'constancia', 4), adj('u2', 'checkpoints', 2)] }).rows;
  assert.deepEqual(c.map((r) => r.total), [6, 6]);
  assert.equal(c[0].uid, 'u1'); // misma Competencia y Formación (0): gana la mayor Constancia
  assert.equal(c[0].rank, 1);
  assert.equal(c[1].rank, 2);
});

test('Desempate final: el mejor resultado en la League Cup', () => {
  const players = P(2);
  const adj = (uid, category, delta) => ({ uid, category, delta, reason: 't' });
  const cup = { id: 'cup', type: 'cup', label: 'League Cup', published: true, status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 3 }, { uid: 'u2', name: 'J2', position: 5 }] };
  // u1: 2 (Cup 3.º) + 8 = 10; u2: 0 (Cup 5.º) + 2 manual en Checkpoints + 8 = 10. Todo igual salvo el puesto en la Cup.
  const adjustments = [adj('u1', 'constancia', 8), adj('u2', 'constancia', 8), adj('u2', 'checkpoints', 2)];
  const rows = S.computeSeason({ players, sessions: [], checkpoints: [cup], adjustments }).rows;
  assert.deepEqual(rows.map((r) => r.total), [10, 10]);
  assert.deepEqual(rows.map((r) => r.categories.checkpoints.final), [2, 2]);
  assert.equal(rows[0].uid, 'u1');
  assert.deepEqual(rows.map((r) => r.rank), [1, 2]);
  // sin la Cup, quedarían empatados
  const noCup = S.computeSeason({ players, sessions: [], checkpoints: [], adjustments: [adj('u1', 'constancia', 8), adj('u1', 'checkpoints', 2), adj('u2', 'constancia', 8), adj('u2', 'checkpoints', 2)] }).rows;
  assert.deepEqual(noCup.map((r) => r.rank), [1, 1]);
});

test('El primer puesto de un torneo semanal no es el primer puesto de la temporada', () => {
  const players = P(2);
  // u1 gana todos los torneos pero casi no asiste ni hace talleres; u2 asiste a todo y rinde en los talleres
  const sessions = season({
    players,
    att: (n) => (n <= 2 ? ['u1', 'u2'] : ['u2']),
    grade: (n, uid) => (uid === 'u2' ? 5 : 1),
    weekly: () => ({ status: 'jugado', entries: [{ uid: 'u1', name: 'Jugador 1', position: 1 }, { uid: 'u2', name: 'Jugador 2', position: 2 }] }),
  });
  const rows = S.computeSeason({ players, sessions, checkpoints: [] }).rows;
  assert.equal(row(rows, 'u1').categories.competencia.final, 30);
  assert.ok(row(rows, 'u2').categories.competencia.final < 30);
  assert.equal(rows[0].uid, 'u2', 'gana la temporada quien rinde de forma integral');
});

test('Validación de resultados: posiciones únicas, enteras y Match Points manuales dentro de 0 a 3', () => {
  assert.equal(S.entriesIssue([{ name: 'A', position: 1 }, { name: 'B', position: 2 }]), '');
  assert.match(S.entriesIssue([{ name: 'A', position: 1 }, { name: 'B', position: 1 }]), /puesto 1/);
  assert.match(S.entriesIssue([{ name: 'A', position: 0 }]), /entero desde 1/);
  assert.match(S.entriesIssue([{ name: 'A', position: 1.5 }]), /entero/);
  assert.match(S.entriesIssue([{ name: ' ', position: 1 }]), /sin nombre/);
  assert.match(S.entriesIssue([{ uid: 'u1', name: 'A', position: 1 }, { uid: 'u1', name: 'A', position: 2 }]), /dos veces/);
  assert.match(S.entriesIssue([{ name: 'A', position: 1, mpOverride: 4 }]), /Match Points/);
  assert.equal(S.entriesIssue([{ name: 'A', position: 5, mpOverride: 1 }]), '');
});

test('8. Jornadas históricas: no se duplican y se calculan igual que una jornada en tiempo real', () => {
  const sessions = [{ id: 'a', number: 1, date: '2026-12-09', status: 'publicada', attendance: {}, grades: {} }];
  assert.equal(S.findDuplicate(sessions, { number: 1, date: '2026-12-16' })?.id, 'a', 'mismo número');
  assert.equal(S.findDuplicate(sessions, { number: 2, date: '2026-12-09' })?.id, 'a', 'misma fecha');
  assert.equal(S.findDuplicate(sessions, { number: 2, date: '2026-12-16' }), undefined);
  assert.equal(S.findDuplicate(sessions, { number: 1, date: '2026-12-09' }, 'a'), undefined, 'al completarla no cuenta contra sí misma');
  assert.equal(S.nextFreeNumber(sessions), 2);
  assert.equal(S.nextFreeNumber(Array.from({ length: 12 }, (_, i) => ({ number: i + 1 }))), undefined, 'máximo 12 sesiones');
  // la fecha no afecta el cálculo: una jornada del 9 de diciembre registrada hoy vale igual
  const players = P(1);
  const mk = (date) => ({ id: 'x', number: 1, date, status: 'publicada', attendance: { u1: true }, grades: { u1: 4 }, weekly: { status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] } });
  const a = S.computeSeason({ players, sessions: [mk('2026-12-09')], checkpoints: [] }).rows[0];
  const b = S.computeSeason({ players, sessions: [mk('2027-02-01')], checkpoints: [] }).rows[0];
  assert.deepEqual([a.total, a.categories], [b.total, b.categories]);
});

test('Publicar: lo que impide y lo que advierte', () => {
  const roster = P(3);
  const ok = { id: 's', number: 1, date: '2026-12-09', status: 'borrador', attendance: { u1: true, u2: true, u3: false }, grades: { u1: 4, u2: 3 }, weekly: { status: 'jugado', entries: [{ uid: 'u1', name: 'J1', position: 1 }] } };
  assert.deepEqual(S.sessionIssues(ok, roster), { errors: [], warnings: [] });
  assert.ok(S.sessionIssues({ ...ok, grades: { u1: 4, u3: 5 } }, roster).errors.some((e) => /no asistió/.test(e)), 'nota de un ausente');
  assert.ok(S.sessionIssues({ ...ok, grades: { u1: 4.3 } }, roster).errors.some((e) => /Nota inválida/.test(e)));
  assert.ok(S.sessionIssues({ ...ok, weekly: { status: 'pendiente', entries: [] } }, roster).errors.some((e) => /jugado o cancelado/.test(e)));
  assert.ok(S.sessionIssues({ ...ok, weekly: { status: 'jugado', entries: [] } }, roster).errors.some((e) => /sin resultados|no tiene resultados/.test(e)));
  assert.deepEqual(S.sessionIssues({ ...ok, weekly: { status: 'cancelado', entries: [] } }, roster).errors, [], 'un torneo cancelado se puede publicar');
  assert.ok(S.sessionIssues({ ...ok, attendance: { u1: false, u2: false } }, roster).errors.some((e) => /ningún asistente/.test(e)));
  assert.ok(S.sessionIssues({ ...ok, grades: { u1: 4 } }, roster).warnings.some((w) => /sin nota/.test(w)));
  assert.ok(S.sessionIssues({ ...ok, date: '' }, roster).errors.some((e) => /fecha/.test(e)));
  assert.ok(S.sessionIssues({ ...ok, number: 13 }, roster).errors.some((e) => /entre 1 y 12/.test(e)));
});

test('9, 10 y 11. Las correcciones generan el historial: quién, qué categoría, valor anterior y nuevo', () => {
  const names = { u1: 'Ana', u2: 'Beto' };
  const nameOf = (u) => names[u] ?? u;
  const before = { id: 's', number: 1, date: '2026-12-09', status: 'publicada', attendance: { u1: true, u2: false }, grades: { u1: 3 }, weekly: { status: 'jugado', entries: [{ uid: 'u1', name: 'Ana', position: 2 }, { name: 'Visita', position: 1 }] } };
  const after = { ...before, attendance: { u1: true, u2: true }, grades: { u1: 4.5, u2: 2 }, weekly: { status: 'jugado', entries: [{ uid: 'u1', name: 'Ana', position: 1 }, { name: 'Visita', position: 2 }] } };
  const changes = S.diffSession(before, after, nameOf);
  const find = (field, who) => changes.find((c) => c.field === field && c.playerName === who);
  assert.deepEqual(find('asistencia', 'Beto'), { category: 'constancia', playerUid: 'u2', playerName: 'Beto', field: 'asistencia', before: false, after: true });
  assert.deepEqual(find('nota del taller', 'Ana'), { category: 'formacion', playerUid: 'u1', playerName: 'Ana', field: 'nota del taller', before: 3, after: 4.5 });
  assert.deepEqual(find('nota del taller', 'Beto'), { category: 'formacion', playerUid: 'u2', playerName: 'Beto', field: 'nota del taller', before: null, after: 2 });
  assert.deepEqual(find('posición en el torneo', 'Ana'), { category: 'competencia', playerUid: 'u1', playerName: 'Ana', field: 'posición en el torneo', before: 2, after: 1 });
  assert.ok(find('posición en el torneo', 'Visita (externo)'), 'los externos también quedan registrados');
  assert.equal(S.diffSession(before, before, nameOf).length, 0, 'sin cambios no hay historial');
  const moved = S.diffSession(before, { ...before, date: '2026-12-10', number: 2 }, nameOf);
  assert.deepEqual(moved.map((c) => c.field), ['fecha', 'número de sesión']);
  // checkpoints
  const cpBefore = { id: 'c', type: 'challenge', label: 'Challenge diciembre', date: null, published: false, status: 'pendiente', entries: [] };
  const cpAfter = { ...cpBefore, date: '2026-12-27', status: 'jugado', entries: [{ uid: 'u1', name: 'Ana', position: 1 }] };
  assert.deepEqual(S.diffCheckpoint(cpBefore, cpAfter).map((c) => c.field), ['fecha de Challenge diciembre', 'estado de Challenge diciembre', 'posición en Challenge diciembre']);
});

test('Los puntos se calculan solo con lo publicado: pendiente de validación no es oficial', () => {
  const players = P(1);
  const sessions = season({ players, n: 3 });
  sessions[2].status = 'pendiente';
  const { rows, publishedSessions } = S.computeSeason({ players, sessions, checkpoints: [] });
  assert.equal(publishedSessions, 2);
  assert.equal(row(rows, 'u1').categories.constancia.final, 6);
});

test('Inscripción tardía: registrar participación anterior a la inscripción exige evidencia; corregir lo ya registrado, no', () => {
  const roster = [
    { uid: 'a', name: 'Ana', enrolledDate: '2026-12-01' }, // inscrita antes de la sesión
    { uid: 'b', name: 'Beto', enrolledDate: '2026-12-21' }, // inscrito después
    { uid: 'c', name: 'Cata' }, // sin fecha
  ];
  const draft = { id: 's', number: 1, date: '2026-12-09', status: 'borrador', attendance: { a: true, b: true, c: true }, grades: { a: 4, b: 3 }, weekly: { status: 'jugado', entries: [{ uid: 'b', name: 'Beto', position: 2 }] } };
  assert.deepEqual(S.lateParticipants(draft, undefined, roster).map((p) => p.uid), ['b'], 'solo quien se inscribió después de la sesión');
  // ya estaba registrado: corregir su nota no pide evidencia de nuevo
  const saved = { ...draft, status: 'publicada' };
  assert.deepEqual(S.lateParticipants({ ...saved, grades: { a: 4, b: 4.5 } }, saved, roster), []);
  // pero agregarle algo nuevo sí (una nota que no tenía)
  const onlyAttendance = { ...saved, grades: { a: 4 }, weekly: { status: 'cancelado', entries: [] } };
  assert.deepEqual(S.lateParticipants({ ...onlyAttendance, grades: { a: 4, b: 3 } }, onlyAttendance, roster).map((p) => p.uid), ['b']);
  // inscrito el mismo día de la sesión: no es tardío
  assert.deepEqual(S.lateParticipants(draft, undefined, [{ uid: 'b', name: 'Beto', enrolledDate: '2026-12-09' }]), []);
  // un ausente sin nota ni resultado no cuenta
  assert.deepEqual(S.lateParticipants({ ...draft, attendance: { b: false }, grades: {}, weekly: { status: 'cancelado', entries: [] } }, undefined, roster), []);
});

test('Estados de inscripción y versión de las reglas', () => {
  assert.deepEqual(Object.keys(S.ENROLLMENT_STATUS_ES), ['pendiente', 'inscrito', 'rechazada', 'retirado']);
  assert.ok(S.RULES_VERSION.length > 0);
});

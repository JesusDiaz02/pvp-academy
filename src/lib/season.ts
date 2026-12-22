/**
 * GoBaqSquad Academy — Segunda Temporada: reglas de puntuación (100 puntos).
 * Lógica pura y sin dependencias, para poder probarla por separado (npm run test:unit).
 *
 *   Constancia  40  = sesiones asistidas × 3, + 4 si asistió a las 12
 *   Formación   20  = (suma de las notas de los 12 talleres / 60) × 20
 *   Competencia 30  = 10 mejores de 12 torneos semanales (1.º 3, 2.º 2, 3.º 1, resto 0)
 *   Checkpoints 10  = 3 League Challenge (1.º 2, 2.º 1; máx. 6) + League Cup (4, 3, 2, 1; máx. 4)
 *
 * Solo cuentan las sesiones y Checkpoints PUBLICADOS. Los ajustes manuales se suman aparte,
 * se muestran separados de lo calculado y nunca pasan el tope de la categoría.
 */

export type Category = 'constancia' | 'formacion' | 'competencia' | 'checkpoints';
export const CATEGORIES: Category[] = ['constancia', 'formacion', 'competencia', 'checkpoints'];
export const CATEGORY_ES: Record<Category, string> = { constancia: 'Constancia', formacion: 'Formación', competencia: 'Competencia', checkpoints: 'Checkpoints' };
export const CAPS: Record<Category, number> = { constancia: 40, formacion: 20, competencia: 30, checkpoints: 10 };
export const MAX_TOTAL = 100;

export const RULES = {
  sessions: 12,
  perSession: 3,
  fullAttendanceBonus: 4,
  gradeMax: 5,
  /** Paso de las notas de taller (enteros y medios puntos). */
  gradeStep: 0.5,
  formacionDivisor: 60,
  bestTournaments: 10,
  matchPoints: [3, 2, 1],
  challengePoints: [2, 1],
  challengeCap: 6,
  cupPoints: [4, 3, 2, 1],
  cupCap: 4,
};

/** Estados de la inscripción de un usuario a una temporada. Sin registro = "no inscrito". */
export type EnrollmentStatus = 'pendiente' | 'inscrito' | 'rechazada' | 'retirado';
export const ENROLLMENT_STATUS_ES: Record<EnrollmentStatus, string> = { pendiente: 'Solicitud pendiente', inscrito: 'Inscrito', rechazada: 'Solicitud rechazada', retirado: 'Retirado' };
/** Versión de las reglas que el jugador acepta al inscribirse (cámbiala si las reglas cambian). */
export const RULES_VERSION = 'segunda-temporada-v1';

export type SessionStatus = 'borrador' | 'pendiente' | 'publicada';
export const SESSION_STATUS_ES: Record<SessionStatus, string> = { borrador: 'Borrador', pendiente: 'Pendiente de validación', publicada: 'Publicada' };
export type EventStatus = 'pendiente' | 'jugado' | 'cancelado';

/** Un resultado de torneo o Checkpoint. Sin `uid` (o con un uid no inscrito) es un participante externo. */
export type Entry = { uid?: string; name: string; position: number; mpOverride?: number };
export type Session = {
  id: string;
  number: number;
  /** AAAA-MM-DD, la fecha real (puede ser anterior a hoy). */
  date: string;
  status: SessionStatus;
  attendance: Record<string, boolean>;
  grades: Record<string, number>;
  weekly?: { status: EventStatus; entries: Entry[] };
};
export type Checkpoint = { id: string; type: 'challenge' | 'cup'; label: string; date?: string | null; published: boolean; status: EventStatus; entries: Entry[] };
export type Adjustment = { id?: string; uid: string; category: Category; delta: number; reason: string; exception?: boolean; at?: number; byName?: string };
export type PlayerRef = { uid: string; name: string };

const round2 = (x: number) => Math.round(x * 100) / 100;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

// ---------------------------------------------------------------- fórmulas por categoría

/** Constancia = (sesiones × 3) + 4 si asistió a las 12. Máx. 40. Las ausencias no restan. */
export const constanciaOf = (attended: number) => Math.min(CAPS.constancia, attended * RULES.perSession + (attended >= RULES.sessions ? RULES.fullAttendanceBonus : 0));

/** Formación = (suma de notas / 60) × 20. Las notas que faltan cuentan 0 (el divisor es siempre 60). Máx. 20. */
export const formacionOf = (grades: number[]) => round2(Math.min(CAPS.formacion, (grades.reduce((s, g) => s + g, 0) / RULES.formacionDivisor) * CAPS.formacion));

/** Una nota de taller válida: de 0 a 5, en pasos de medio punto. */
export const validGrade = (g: unknown): g is number => typeof g === 'number' && Number.isFinite(g) && g >= 0 && g <= RULES.gradeMax && Math.abs(g / RULES.gradeStep - Math.round(g / RULES.gradeStep)) < 1e-9;

/** Puntos de referencia de una nota (la tabla del reglamento: 5 → 1,67). */
export const gradeReference = (g: number) => round2((g / RULES.formacionDivisor) * CAPS.formacion);

const at = (table: number[], position: number) => (Number.isInteger(position) && position >= 1 ? (table[position - 1] ?? 0) : 0);
export const matchPointsOf = (position: number) => at(RULES.matchPoints, position);
export const challengePointsOf = (position: number) => at(RULES.challengePoints, position);
export const cupPointsOf = (position: number) => at(RULES.cupPoints, position);

/** Competencia: los 10 mejores resultados (Match Points) de los torneos jugados. Máx. 30. */
export function competenciaOf(results: { mp: number }[]) {
  const order = results.map((r, i) => ({ i, mp: r.mp })).sort((a, b) => b.mp - a.mp || a.i - b.i);
  const counted = new Set(order.slice(0, RULES.bestTournaments).map((o) => o.i));
  const total = Math.min(CAPS.competencia, [...counted].reduce((s, i) => s + results[i].mp, 0));
  return { total, counted };
}

// ---------------------------------------------------------------- cálculo de la temporada

export type CategoryValue = {
  /** Calculado automáticamente con las reglas oficiales. */
  auto: number;
  /** Suma de los ajustes manuales (solo lo que cabe bajo el tope). */
  manual: number;
  final: number;
  cap: number;
  /** El ajuste manual fue recortado por el tope de la categoría. */
  clamped: boolean;
};
export type Row = {
  uid: string;
  name: string;
  rank: number;
  /** Comparte posición con otro jugador (empate en todos los criterios). */
  tie: boolean;
  total: number;
  categories: Record<Category, CategoryValue>;
  detail: {
    attended: number;
    publishedSessions: number;
    fullAttendanceBonus: boolean;
    sessions: { number: number; date: string; present: boolean; grade: number | null }[];
    tournaments: { number: number; date: string; position: number; mp: number; counted: boolean; manualMp: boolean }[];
    checkpoints: { id: string; label: string; type: 'challenge' | 'cup'; date?: string | null; position: number | null; points: number }[];
    cupBest: number | null;
  };
};

export function computeSeason(input: { players: PlayerRef[]; sessions: Session[]; checkpoints: Checkpoint[]; adjustments?: Adjustment[] }): { rows: Row[]; publishedSessions: number } {
  const published = input.sessions.filter((s) => s.status === 'publicada').sort((a, b) => a.number - b.number);
  const cps = input.checkpoints.filter((c) => c.published && c.status === 'jugado');
  const adjustments = input.adjustments ?? [];

  const rows: Row[] = input.players.map((p) => {
    // Constancia y Formación (solo sesiones publicadas)
    const sessions = published.map((s) => {
      const present = s.attendance[p.uid] === true;
      const g = s.grades[p.uid];
      return { number: s.number, date: s.date, present, grade: present && validGrade(g) ? g : null };
    });
    const attended = sessions.filter((s) => s.present).length;
    // Competencia: resultados de los torneos jugados en que participó (los externos no cuentan)
    const results: Row['detail']['tournaments'] = [];
    for (const s of published) {
      if (s.weekly?.status !== 'jugado') continue;
      const e = s.weekly.entries.find((x) => x.uid === p.uid);
      if (!e) continue;
      results.push({ number: s.number, date: s.date, position: e.position, mp: e.mpOverride ?? matchPointsOf(e.position), counted: false, manualMp: e.mpOverride !== undefined });
    }
    const comp = competenciaOf(results);
    results.forEach((r, i) => (r.counted = comp.counted.has(i)));
    // Checkpoints
    const checkpoints = cps.map((c) => {
      const e = c.entries.find((x) => x.uid === p.uid);
      return { id: c.id, label: c.label, type: c.type, date: c.date, position: e ? e.position : null, points: e ? (c.type === 'cup' ? cupPointsOf(e.position) : challengePointsOf(e.position)) : 0 };
    });
    const chPts = Math.min(RULES.challengeCap, checkpoints.filter((c) => c.type === 'challenge').reduce((s, c) => s + c.points, 0));
    const cupPts = Math.min(RULES.cupCap, checkpoints.filter((c) => c.type === 'cup').reduce((s, c) => s + c.points, 0));
    const cupPositions = checkpoints.filter((c) => c.type === 'cup' && c.position !== null).map((c) => c.position as number);

    const autos: Record<Category, number> = {
      constancia: constanciaOf(attended),
      formacion: formacionOf(sessions.map((s) => s.grade ?? 0)),
      competencia: comp.total,
      checkpoints: Math.min(CAPS.checkpoints, chPts + cupPts),
    };
    const categories = {} as Record<Category, CategoryValue>;
    for (const cat of CATEGORIES) {
      const manualRaw = round2(adjustments.filter((a) => a.uid === p.uid && a.category === cat).reduce((s, a) => s + a.delta, 0));
      const final = round2(clamp(autos[cat] + manualRaw, 0, CAPS[cat]));
      categories[cat] = { auto: autos[cat], manual: round2(final - autos[cat]), final, cap: CAPS[cat], clamped: final !== round2(autos[cat] + manualRaw) };
    }
    return {
      uid: p.uid,
      name: p.name,
      rank: 0,
      tie: false,
      total: round2(CATEGORIES.reduce((s, c) => s + categories[c].final, 0)),
      categories,
      detail: { attended, publishedSessions: published.length, fullAttendanceBonus: attended >= RULES.sessions, sessions, tournaments: results, checkpoints, cupBest: cupPositions.length ? Math.min(...cupPositions) : null },
    };
  });

  // Clasificación: total, y para desempatar: Competencia, Formación, Constancia y mejor resultado en League Cup
  const cmp = (a: Row, b: Row) =>
    b.total - a.total ||
    b.categories.competencia.final - a.categories.competencia.final ||
    b.categories.formacion.final - a.categories.formacion.final ||
    b.categories.constancia.final - a.categories.constancia.final ||
    // Sin resultado en la League Cup = peor que cualquier puesto (un número grande, no Infinity: Infinity - Infinity es NaN)
    (a.detail.cupBest ?? 9999) - (b.detail.cupBest ?? 9999);
  rows.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name));
  for (const r of rows) r.rank = 1 + rows.filter((o) => cmp(o, r) < 0).length;
  for (const r of rows) r.tie = rows.some((o) => o !== r && cmp(o, r) === 0);
  return { rows, publishedSessions: published.length };
}

// ---------------------------------------------------------------- validaciones

/** Problema de una lista de resultados (posiciones repetidas o inválidas), o '' si está bien. */
export function entriesIssue(entries: Entry[]): string {
  const seen = new Set<number>();
  const uids = new Set<string>();
  for (const e of entries) {
    if (!e.name.trim()) return 'Hay un participante sin nombre.';
    if (!Number.isInteger(e.position) || e.position < 1) return `La posición de ${e.name} debe ser un número entero desde 1.`;
    if (seen.has(e.position)) return `Hay dos participantes en el puesto ${e.position}.`;
    seen.add(e.position);
    if (e.uid) {
      if (uids.has(e.uid)) return `${e.name} aparece dos veces.`;
      uids.add(e.uid);
    }
    if (e.mpOverride !== undefined && !(Number.isFinite(e.mpOverride) && e.mpOverride >= 0 && e.mpOverride <= RULES.matchPoints[0])) return `Los Match Points de ${e.name} deben estar entre 0 y ${RULES.matchPoints[0]}.`;
  }
  return '';
}

/** Una sesión con el mismo número o la misma fecha: para no duplicar jornadas. */
export const findDuplicate = (sessions: Session[], c: { number: number; date: string }, ignoreId?: string) => sessions.find((s) => s.id !== ignoreId && (s.number === c.number || s.date === c.date));
export const nextFreeNumber = (sessions: Session[]) => {
  const used = new Set(sessions.map((s) => s.number));
  for (let n = 1; n <= RULES.sessions; n++) if (!used.has(n)) return n;
  return undefined;
};

/** Qué impide publicar una sesión (errors) y qué conviene revisar (warnings). */
export function sessionIssues(s: Session, roster: PlayerRef[]): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.date)) errors.push('Falta la fecha de la sesión.');
  if (!Number.isInteger(s.number) || s.number < 1 || s.number > RULES.sessions) errors.push(`El número de sesión debe estar entre 1 y ${RULES.sessions}.`);
  const present = roster.filter((p) => s.attendance[p.uid] === true);
  if (present.length === 0) errors.push('No hay ningún asistente registrado.');
  for (const [uid, g] of Object.entries(s.grades)) {
    if (!validGrade(g)) errors.push(`Nota inválida (${g}): debe ser de 0 a 5 en pasos de 0,5.`);
    else if (s.attendance[uid] !== true) errors.push(`${roster.find((p) => p.uid === uid)?.name ?? uid} tiene nota pero no asistió: corrige primero la asistencia.`);
  }
  const noGrade = present.filter((p) => s.grades[p.uid] === undefined);
  if (noGrade.length) warnings.push(`${noGrade.length} ${noGrade.length === 1 ? 'asistente' : 'asistentes'} sin nota de taller (contará 0): ${noGrade.map((p) => p.name).join(', ')}.`);
  if (!s.weekly || s.weekly.status === 'pendiente') errors.push('Marca el torneo semanal como jugado o cancelado.');
  else if (s.weekly.status === 'jugado') {
    if (s.weekly.entries.length === 0) errors.push('El torneo está marcado como jugado pero no tiene resultados.');
    const issue = entriesIssue(s.weekly.entries);
    if (issue) errors.push(issue);
  }
  return { errors, warnings };
}

// ---------------------------------------------------------------- historial de cambios

export type Change = { category: Category | 'sesion'; playerUid?: string; playerName?: string; field: string; before: unknown; after: unknown };

/** Diferencias entre dos versiones de una sesión, para el historial de auditoría. */
export function diffSession(before: Session | undefined, after: Session, nameOf: (uid: string) => string): Change[] {
  const out: Change[] = [];
  if (!before) return out;
  if (before.date !== after.date) out.push({ category: 'sesion', field: 'fecha', before: before.date, after: after.date });
  if (before.number !== after.number) out.push({ category: 'sesion', field: 'número de sesión', before: before.number, after: after.number });
  for (const uid of new Set([...Object.keys(before.attendance), ...Object.keys(after.attendance)])) {
    const b = before.attendance[uid] === true;
    const a = after.attendance[uid] === true;
    if (a !== b) out.push({ category: 'constancia', playerUid: uid, playerName: nameOf(uid), field: 'asistencia', before: b, after: a });
  }
  for (const uid of new Set([...Object.keys(before.grades), ...Object.keys(after.grades)])) {
    const b = before.grades[uid] ?? null;
    const a = after.grades[uid] ?? null;
    if (a !== b) out.push({ category: 'formacion', playerUid: uid, playerName: nameOf(uid), field: 'nota del taller', before: b, after: a });
  }
  diffEntries(out, before.weekly?.entries ?? [], after.weekly?.entries ?? [], 'competencia', 'posición en el torneo');
  if ((before.weekly?.status ?? 'pendiente') !== (after.weekly?.status ?? 'pendiente')) out.push({ category: 'competencia', field: 'estado del torneo', before: before.weekly?.status ?? 'pendiente', after: after.weekly?.status ?? 'pendiente' });
  return out;
}

/** Diferencias entre dos versiones de un Checkpoint. */
export function diffCheckpoint(before: Checkpoint, after: Checkpoint): Change[] {
  const out: Change[] = [];
  if ((before.date ?? null) !== (after.date ?? null)) out.push({ category: 'checkpoints', field: `fecha de ${after.label}`, before: before.date ?? null, after: after.date ?? null });
  if (before.status !== after.status) out.push({ category: 'checkpoints', field: `estado de ${after.label}`, before: before.status, after: after.status });
  diffEntries(out, before.entries, after.entries, 'checkpoints', `posición en ${after.label}`);
  return out;
}

function diffEntries(out: Change[], before: Entry[], after: Entry[], category: Category, field: string) {
  const key = (e: Entry) => e.uid ?? `ext:${e.name.trim().toLowerCase()}`;
  const b = new Map(before.map((e) => [key(e), e]));
  const a = new Map(after.map((e) => [key(e), e]));
  for (const k of new Set([...b.keys(), ...a.keys()])) {
    const x = b.get(k);
    const y = a.get(k);
    const name = (y ?? x)!.name;
    const ext = !(y ?? x)!.uid;
    const label = ext ? `${name} (externo)` : name;
    if (x?.position !== y?.position) out.push({ category, playerUid: (y ?? x)!.uid, playerName: label, field, before: x?.position ?? null, after: y?.position ?? null });
    if (x && y && x.mpOverride !== y.mpOverride) out.push({ category, playerUid: y.uid, playerName: label, field: 'Match Points manuales', before: x.mpOverride ?? null, after: y.mpOverride ?? null });
  }
}

/** ¿Cabe un ajuste manual? Devuelve el valor final de la categoría o un mensaje si pasa el tope. */
export function checkAdjustment(auto: number, manualSoFar: number, delta: number, category: Category): { ok: true; final: number } | { ok: false; error: string } {
  const final = round2(auto + manualSoFar + delta);
  if (final > CAPS[category]) return { ok: false, error: `Pasaría el máximo de ${CATEGORY_ES[category]} (${CAPS[category]}): quedaría en ${final}.` };
  if (final < 0) return { ok: false, error: `${CATEGORY_ES[category]} no puede quedar por debajo de 0 (quedaría en ${final}).` };
  return { ok: true, final };
}

// ---------------------------------------------------------------- inscripción tardía

/**
 * Jugadores inscritos DESPUÉS de la fecha de la sesión a los que se les está agregando ahora una asistencia,
 * una nota o un resultado de torneo que antes no tenían. Registrar participación anterior a la inscripción
 * exige evidencia: no se inventan asistencias, notas ni resultados. Corregir lo que ya estaba registrado no la pide.
 */
export function lateParticipants(draft: Session, original: Session | undefined, roster: { uid: string; name: string; enrolledDate?: string }[]) {
  return roster.filter((p) => {
    if (!p.enrolledDate || p.enrolledDate <= draft.date) return false;
    const att = draft.attendance[p.uid] === true && original?.attendance[p.uid] !== true;
    const grade = draft.grades[p.uid] !== undefined && original?.grades[p.uid] === undefined;
    const entry = !!draft.weekly?.entries.some((e) => e.uid === p.uid) && !original?.weekly?.entries.some((e) => e.uid === p.uid);
    return att || grade || entry;
  });
}

import { collection, doc, getDoc, limit, orderBy, query, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { useSnap } from './live';
import { computeSeason, RULES, RULES_VERSION, type Adjustment, type Category, type Checkpoint, type EnrollmentStatus, type PlayerRef, type Row, type Session } from './season';

/**
 * GoBaqSquad Academy — Segunda Temporada. Estructura en Firestore:
 *   seasons/{id}                     datos de la temporada
 *   seasons/{id}/enrollments/{uid}   inscripción de cada usuario a la temporada (estado, fechas y aceptación de las reglas)
 *   seasons/{id}/sessions/{sid}      sesiones: asistencia, taller y notas, torneo semanal y su estado
 *   seasons/{id}/checkpoints/{cid}   3 League Challenge y 1 League Cup
 *   seasons/{id}/adjustments/{aid}   ajustes manuales de puntos (solo se agregan)
 *   seasons/{id}/audit/{aid}         historial de cambios y correcciones (solo se agrega)
 *   seasons/{id}/standings/current   clasificación PUBLICADA (la ven todos)
 *   seasons/{id}/progress/{uid}      desglose publicado de cada jugador (lo ve él y el personal)
 *   seasons/{id}/challenges/{id}     retos especiales (prueba piloto, sin puntos)
 * Las reglas de puntuación viven en src/lib/season.ts.
 */
export const SEASON_ID = 'segunda-temporada';
export const SEASON_SEED = { name: 'GoBaqSquad Academy — Segunda Temporada', startDate: '2026-12-09', endDate: '2027-02-28', totalSessions: RULES.sessions };
/** Fechas previstas de los Checkpoints (editables desde administración). La League Cup queda por confirmar. */
export const CHECKPOINT_SEED: Pick<Checkpoint, 'id' | 'type' | 'label' | 'date'>[] = [
  { id: 'challenge-dic', type: 'challenge', label: 'League Challenge de diciembre', date: '2026-12-27' },
  { id: 'challenge-ene', type: 'challenge', label: 'League Challenge de enero', date: '2027-01-31' },
  { id: 'challenge-feb', type: 'challenge', label: 'League Challenge de febrero', date: '2027-02-14' },
  { id: 'cup', type: 'cup', label: 'League Cup', date: null },
];

const sref = () => doc(db!, 'seasons', SEASON_ID);
const sub = (name: string) => collection(db!, 'seasons', SEASON_ID, name);
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)); // Firestore no acepta undefined

export type SeasonDoc = { name: string; startDate: string; endDate: string; totalSessions: number; createdAt: number };
/**
 * Inscripción de un usuario a una temporada. Se vincula a la cuenta existente por su uid: no hay perfiles paralelos.
 * Sin documento = "no inscrito". Solo `inscrito` suma puntos y aparece en la clasificación.
 */
export type EnrollmentDoc = {
  uid: string;
  seasonId: string;
  /** Nombre del perfil (apodo) al inscribirse, para mostrarlo en la clasificación. */
  name: string;
  status: EnrollmentStatus;
  requestedAt: number;
  /** Fecha real en que pidió inscribirse (AAAA-MM-DD): marca desde cuándo participa; antes de ella los registros piden evidencia. */
  requestedDate?: string;
  /** Fecha de inscripción que vale para la liga (por defecto, la de la solicitud). */
  enrolledDate?: string;
  /** Cuándo el administrador la aprobó. */
  enrolledAt?: number;
  acceptedRules: boolean;
  acceptedAt?: number;
  rulesVersion?: string;
  /** La inscribió el administrador directamente (no hay aceptación de reglas del jugador). */
  viaAdmin?: boolean;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: number;
  withdrawnAt?: number;
  updatedAt: number;
};
/** Un jugador de la liga, tal como lo usan sesiones, torneos y clasificación. */
export type RosterPlayer = PlayerRef & { active: boolean; status: EnrollmentStatus; enrolledAt?: number; enrolledDate?: string };
export type Workshop = { title: string; description?: string; /** Examen de la app vinculado (opcional): sugiere la nota. */ examId?: string };
export type SessionDoc = Session & {
  title?: string;
  notes?: string;
  /** Se registró después de que ocurrió (jornada anterior). Se calcula igual. */
  historic?: boolean;
  workshop?: Workshop;
  /** Desglose opcional de la nota: 5 criterios de 0 a 1 por jugador. */
  rubric?: Record<string, number[]>;
  createdAt: number;
  createdBy: string;
  updatedAt: number;
  updatedBy: string;
  publishedAt?: number;
  publishedBy?: string;
};
export type CheckpointDoc = Checkpoint & { updatedAt?: number };
export type AdjustmentDoc = Adjustment & { id: string; by: string; byName: string; at: number; exception: boolean };
export type AuditEntry = {
  id?: string;
  at: number;
  by: string;
  byName: string;
  /** Qué se hizo: 'corrección', 'ajuste', 'publicación', 'sesión histórica'… */
  action: string;
  category?: Category | 'sesion' | 'temporada';
  playerUid?: string;
  playerName?: string;
  sessionNumber?: number;
  field?: string;
  before?: unknown;
  after?: unknown;
  reason: string;
  exception?: boolean;
};
export type StandRow = { uid: string; name: string; rank: number; tie: boolean; total: number; constancia: number; formacion: number; competencia: number; checkpoints: number };
export type StandingsDoc = { rows: StandRow[]; computedAt: number; computedBy: string; publishedSessions: number; totalSessions: number };
export type ProgressDoc = Pick<Row, 'uid' | 'name' | 'rank' | 'tie' | 'total' | 'categories' | 'detail'> & {
  adjustments: { category: Category; delta: number; reason: string; exception: boolean; at: number; byName: string }[];
  computedAt: number;
};
export type Challenge = {
  id: string;
  name: string;
  pokemon: string[];
  conditions: string;
  status: 'borrador' | 'abierto' | 'cerrado';
  participants: { uid?: string; name: string }[];
  results: { name: string; result: string; notes: string }[];
  notes: string;
  createdAt: number;
};

// ---------------------------------------------------------------- lecturas en vivo

const one = <T,>(r: { data: T[] | null; error?: string }) => ({ data: r.data ? (r.data[0] ?? undefined) : null, error: r.error });
export const useSeason = () => one(useSnap(() => sref(), [], (_id, d) => d as SeasonDoc));
export function useEnrollments() {
  const r = useSnap(() => sub('enrollments'), [], (_id, d) => d as EnrollmentDoc);
  return { ...r, data: r.data?.sort((a, b) => a.name.localeCompare(b.name)) ?? null };
}
/** Los jugadores de la liga: salen de las inscripciones (solo los `inscrito` están activos). */
export function useRoster() {
  const r = useEnrollments();
  const data: RosterPlayer[] | null = r.data ? r.data.map((e) => ({ uid: e.uid, name: e.name, active: e.status === 'inscrito', status: e.status, enrolledAt: e.enrolledAt, enrolledDate: e.enrolledDate })) : null;
  return { data, error: r.error };
}
export const useMyEnrollment = (uid?: string) => one(useSnap(() => (uid ? doc(sub('enrollments'), uid) : null), [uid], (_id, d) => d as EnrollmentDoc));
export function useSessions() {
  const r = useSnap(() => sub('sessions'), [], (id, d) => ({ ...(d as Omit<SessionDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => a.number - b.number) ?? null };
}
export const useCheckpoints = () => {
  const r = useSnap(() => sub('checkpoints'), [], (id, d) => ({ ...(d as Omit<CheckpointDoc, 'id'>), id }));
  const order = CHECKPOINT_SEED.map((c) => c.id);
  return { ...r, data: r.data?.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) ?? null };
};
export function useAdjustments() {
  const r = useSnap(() => sub('adjustments'), [], (id, d) => ({ ...(d as Omit<AdjustmentDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.at - a.at) ?? null };
}
export const useAudit = () => useSnap(() => query(sub('audit'), orderBy('at', 'desc'), limit(500)), [], (id, d) => ({ ...(d as AuditEntry), id }));
export const useStandingsDoc = () => one(useSnap(() => doc(sub('standings'), 'current'), [], (_id, d) => d as StandingsDoc));
export const useProgress = (uid?: string) => one(useSnap(() => (uid ? doc(sub('progress'), uid) : null), [uid], (_id, d) => d as ProgressDoc));
export function useChallenges() {
  const r = useSnap(() => sub('challenges'), [], (id, d) => ({ ...(d as Omit<Challenge, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.createdAt - a.createdAt) ?? null };
}

// ---------------------------------------------------------------- escrituras

/** Crea la temporada y sus 4 Checkpoints si todavía no existen (no pisa nada si ya están). */
export async function ensureSeason(adminUid: string) {
  if ((await getDoc(sref())).exists()) return false;
  const b = writeBatch(db!);
  b.set(sref(), { ...SEASON_SEED, createdAt: Date.now(), createdBy: adminUid });
  for (const c of CHECKPOINT_SEED) b.set(doc(sub('checkpoints'), c.id), { ...c, published: false, status: 'pendiente', entries: [], updatedAt: Date.now() });
  await b.commit();
  return true;
}

const localDate = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** El propio usuario pide inscribirse: acepta las reglas y queda "pendiente" hasta que el administrador la apruebe. */
export async function requestEnrollment(u: { uid: string; name: string }, previous?: EnrollmentStatus) {
  const now = Date.now();
  const b = writeBatch(db!);
  b.set(
    doc(sub('enrollments'), u.uid),
    clean({ uid: u.uid, seasonId: SEASON_ID, name: u.name, status: 'pendiente', requestedAt: now, requestedDate: localDate(now), enrolledDate: previous ? undefined : localDate(now), acceptedRules: true, acceptedAt: now, rulesVersion: RULES_VERSION, updatedAt: now }),
    { merge: true },
  );
  b.set(doc(sub('audit')), clean({ at: now, by: u.uid, byName: u.name, action: 'inscripción: solicitud', category: 'temporada', playerUid: u.uid, playerName: u.name, field: 'estado de inscripción', before: previous ?? 'no inscrito', after: 'pendiente', reason: 'El jugador confirmó su participación y aceptó las reglas de puntuación.' } satisfies AuditEntry));
  await b.commit();
}

/** El propio jugador se retira de la liga (conserva su historial). */
export async function withdrawEnrollment(u: { uid: string; name: string }, previous: EnrollmentStatus, reason: string) {
  const now = Date.now();
  const b = writeBatch(db!);
  b.update(doc(sub('enrollments'), u.uid), { status: 'retirado', withdrawnAt: now, updatedAt: now });
  b.set(doc(sub('audit')), clean({ at: now, by: u.uid, byName: u.name, action: 'inscripción: retiro', category: 'temporada', playerUid: u.uid, playerName: u.name, field: 'estado de inscripción', before: previous, after: 'retirado', reason: reason || 'El jugador se retiró de la liga.' } satisfies AuditEntry));
  await b.commit();
}

/**
 * El administrador aprueba, rechaza, retira, modifica o inscribe directamente. Cada cambio deja su registro.
 * `current` es la inscripción actual (undefined si el usuario no tenía).
 */
export async function setEnrollmentByAdmin(
  target: { uid: string; name: string },
  current: EnrollmentDoc | undefined,
  patch: { status: EnrollmentStatus; enrolledDate?: string },
  reason: string,
  admin: { uid: string; name: string },
) {
  const now = Date.now();
  const b = writeBatch(db!);
  const enrolling = patch.status === 'inscrito';
  const data: Partial<EnrollmentDoc> & { uid: string; seasonId: string } = {
    uid: target.uid,
    seasonId: SEASON_ID,
    name: target.name,
    status: patch.status,
    decidedBy: admin.uid,
    decidedByName: admin.name,
    decidedAt: now,
    updatedAt: now,
  };
  if (!current) Object.assign(data, { requestedAt: now, requestedDate: localDate(now), acceptedRules: false, viaAdmin: true, enrolledDate: localDate(now) });
  if (enrolling && !current?.enrolledAt) data.enrolledAt = now;
  if (enrolling && !current?.enrolledDate && current) data.enrolledDate = current.requestedDate ?? localDate(now);
  if (patch.enrolledDate) data.enrolledDate = patch.enrolledDate;
  if (patch.status === 'retirado') data.withdrawnAt = now;
  b.set(doc(sub('enrollments'), target.uid), clean(data), { merge: true });
  const changes: AuditEntry[] = [];
  const base = { at: now, by: admin.uid, byName: admin.name, action: 'inscripción', category: 'temporada' as const, playerUid: target.uid, playerName: target.name };
  if ((current?.status ?? 'no inscrito') !== patch.status) changes.push({ ...base, field: 'estado de inscripción', before: current?.status ?? 'no inscrito', after: patch.status, reason });
  if (patch.enrolledDate && patch.enrolledDate !== current?.enrolledDate) changes.push({ ...base, field: 'fecha de inscripción', before: current?.enrolledDate ?? null, after: patch.enrolledDate, reason });
  for (const a of changes) b.set(doc(sub('audit')), clean(a));
  await b.commit();
}

/**
 * Guarda una sesión junto con su historial de cambios en un solo guardado.
 * `only` limita los campos escritos (el docente solo puede tocar el taller y las notas).
 */
export async function saveSession(s: SessionDoc, audits: AuditEntry[], only?: (keyof SessionDoc)[]) {
  const b = writeBatch(db!);
  const ref = doc(sub('sessions'), s.id);
  if (only) b.update(ref, clean(Object.fromEntries(only.map((k) => [k, s[k] ?? null]))));
  else b.set(ref, clean(s));
  for (const a of audits) b.set(doc(sub('audit')), clean(a));
  await b.commit();
}

export async function saveCheckpoint(c: CheckpointDoc, audits: AuditEntry[]) {
  const b = writeBatch(db!);
  b.set(doc(sub('checkpoints'), c.id), clean({ ...c, updatedAt: Date.now() }));
  for (const a of audits) b.set(doc(sub('audit')), clean(a));
  await b.commit();
}

/** Registra un ajuste manual y su entrada en el historial. */
export async function addAdjustment(a: Omit<AdjustmentDoc, 'id'>, audit: AuditEntry) {
  const ref = doc(sub('adjustments'));
  const b = writeBatch(db!);
  b.set(ref, clean(a));
  b.set(doc(sub('audit')), clean(audit));
  await b.commit();
  return ref.id;
}

/** Borra una sesión y deja constancia en el historial. */
export async function deleteSessionDoc(id: string, audit: AuditEntry) {
  const b = writeBatch(db!);
  b.delete(doc(sub('sessions'), id));
  b.set(doc(sub('audit')), clean(audit));
  await b.commit();
}

export const logAudit = (a: AuditEntry) => setDoc(doc(sub('audit')), clean(a));

export const saveChallenge = (c: Challenge) => setDoc(doc(sub('challenges'), c.id), clean(c));

/**
 * Recalcula la clasificación y la publica (junto con el desglose de cada jugador).
 * Solo cuenta lo publicado; lo pendiente o en borrador no aparece como oficial.
 */
export async function publishStandings(input: { roster: RosterPlayer[]; sessions: SessionDoc[]; checkpoints: CheckpointDoc[]; adjustments: AdjustmentDoc[] }, by: { uid: string }) {
  const players = input.roster.filter((p) => p.active).map((p) => ({ uid: p.uid, name: p.name }));
  const { rows, publishedSessions } = computeSeason({ players, sessions: input.sessions, checkpoints: input.checkpoints, adjustments: input.adjustments });
  const now = Date.now();
  const standings: StandingsDoc = {
    rows: rows.map((r) => ({ uid: r.uid, name: r.name, rank: r.rank, tie: r.tie, total: r.total, constancia: r.categories.constancia.final, formacion: r.categories.formacion.final, competencia: r.categories.competencia.final, checkpoints: r.categories.checkpoints.final })),
    computedAt: now,
    computedBy: by.uid,
    publishedSessions,
    totalSessions: RULES.sessions,
  };
  const docs: { ref: ReturnType<typeof doc>; data: unknown }[] = [{ ref: doc(sub('standings'), 'current'), data: standings }];
  for (const r of rows) {
    const progress: ProgressDoc = {
      uid: r.uid,
      name: r.name,
      rank: r.rank,
      tie: r.tie,
      total: r.total,
      categories: r.categories,
      detail: r.detail,
      adjustments: input.adjustments.filter((a) => a.uid === r.uid).map((a) => ({ category: a.category, delta: a.delta, reason: a.reason, exception: a.exception, at: a.at, byName: a.byName })),
      computedAt: now,
    };
    docs.push({ ref: doc(sub('progress'), r.uid), data: progress });
  }
  for (let i = 0; i < docs.length; i += 400) {
    const b = writeBatch(db!);
    docs.slice(i, i + 400).forEach((d) => b.set(d.ref, clean(d.data)));
    await b.commit();
  }
  return standings;
}

/** ¿Hay cambios guardados que todavía no están en la clasificación publicada? (p. ej. una corrección del docente) */
export function pendingChanges(st: StandingsDoc | undefined | null, d: { roster: RosterPlayer[]; sessions: SessionDoc[]; checkpoints: CheckpointDoc[]; adjustments: AdjustmentDoc[] }): string[] {
  const out: string[] = [];
  const at = st?.computedAt ?? 0;
  for (const s of d.sessions) if (s.status === 'publicada' && (s.updatedAt ?? 0) > at) out.push(`Sesión ${s.number} corregida`);
  for (const c of d.checkpoints) if (c.published && (c.updatedAt ?? 0) > at) out.push(`${c.label} modificado`);
  for (const a of d.adjustments) if (a.at > at) out.push('Ajuste manual nuevo');
  const active = d.roster.filter((p) => p.active).map((p) => p.uid).sort().join(',');
  const shown = (st?.rows ?? []).map((r) => r.uid).sort().join(',');
  if (st && active !== shown) out.push('Cambió la lista de inscritos');
  if (!st && d.sessions.some((s) => s.status === 'publicada')) out.push('Todavía no se ha publicado la clasificación');
  return out;
}


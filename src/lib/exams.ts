import { collection, deleteDoc, doc, getDocs, query, setDoc, updateDoc, where, writeBatch, type WriteBatch } from 'firebase/firestore';
import { useAuth } from './auth';
import { db } from './firebase';
import { useSnap } from './live';

/**
 * Exámenes y puntos del grupo. Estructura en Firestore:
 *   periods/{pid}                         periodo (temporada) con su tabla de puntos
 *   periods/{pid}/standings/{uid}         puntos de cada alumno en el periodo (solo exámenes cerrados)
 *   exams/{eid}                           examen SIN respuestas correctas (los alumnos lo leen)
 *   exams/{eid}/private/key               respuestas correctas: solo coaches (y alumnos al cerrar, si `reveal`)
 *   exams/{eid}/attempts/{uid}            lo que respondió el alumno (una sola entrega)
 *   exams/{eid}/grades/{uid}              puntos por pregunta y comentarios; el alumno los ve cuando el examen se cierra
 */
export type QType = 'mc' | 'tf' | 'short' | 'long';
export const QTYPE_ES: Record<QType, string> = { mc: 'Opción múltiple', tf: 'Verdadero / falso', short: 'Respuesta corta', long: 'Desarrollo' };
export type Question = { id: string; type: QType; text: string; points: number; options?: string[] };
/** Respuesta correcta: mc = índice de la opción; tf = true/false; short = respuestas aceptadas (opcional). */
export type QKey = { correct?: number | boolean; accepted?: string[] };
export type ExamStatus = 'borrador' | 'abierto' | 'cerrado';
export const EXAM_STATUS_ES: Record<ExamStatus, string> = { borrador: 'Borrador', abierto: 'Abierto', cerrado: 'Cerrado' };
export type Exam = {
  id: string;
  title: string;
  description?: string;
  periodId: string;
  status: ExamStatus;
  questions: Question[];
  maxPoints: number;
  /** Al cerrar, los alumnos ven las respuestas correctas. */
  reveal: boolean;
  createdBy: string;
  createdAt: number;
};
export type Period = { id: string; name: string; status: 'abierto' | 'cerrado'; publicTable: boolean; createdAt: number; closedAt?: number };
export type Answer = string | number | boolean;
export type Attempt = { uid: string; name: string; answers: Record<string, Answer>; submittedAt: number };
export type Grade = { uid: string; scores: Record<string, number>; comments: Record<string, string>; feedback: string; total: number; graded: boolean; gradedAt: number };
export type Standing = { uid: string; name: string; total: number; byExam: Record<string, number>; updatedAt: number };

const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)); // Firestore no acepta undefined
const examRef = (eid: string) => doc(db!, 'exams', eid);
const keyRef = (eid: string) => doc(db!, 'exams', eid, 'private', 'key');

// ---------- Calificación ----------

/** Compara respuestas cortas sin mayúsculas, tildes ni signos. */
export const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();

/** ¿Esta pregunta tiene que calificarla el coach a mano? (desarrollo, o corta sin respuestas aceptadas) */
export const needsManual = (q: Question, key?: QKey) => q.type === 'long' || (q.type === 'short' && !key?.accepted?.length);

/**
 * Puntos automáticos de una pregunta. score = null si hay que calificarla a mano.
 * review = la respuesta corta no coincidió con las aceptadas: queda en 0 pero conviene revisarla (sinónimos, errores de tipeo).
 */
export function autoScore(q: Question, key: QKey | undefined, answer: Answer | undefined): { score: number | null; review?: boolean } {
  const blank = answer === undefined || answer === '';
  if (blank) return { score: 0 };
  if (q.type === 'mc' || q.type === 'tf') return key?.correct === undefined ? { score: null } : { score: answer === key.correct ? q.points : 0 };
  if (q.type === 'short' && key?.accepted?.length) {
    const ok = key.accepted.some((a) => normalize(a) === normalize(String(answer)));
    return ok ? { score: q.points } : { score: 0, review: true };
  }
  return { score: null };
}

/** Calificación automática inicial de una entrega: lo que se puede calificar solo, y si queda algo pendiente. */
export function autoGrade(exam: Exam, keys: Record<string, QKey>, a: Attempt): Pick<Grade, 'scores' | 'total'> & { pending: boolean } {
  const scores: Record<string, number> = {};
  let pending = false;
  for (const q of exam.questions) {
    const r = autoScore(q, keys[q.id], a.answers[q.id]);
    if (r.score === null) pending = true;
    else scores[q.id] = r.score;
  }
  return { scores, total: Object.values(scores).reduce((s, n) => s + n, 0), pending };
}

/** Texto de una respuesta (del alumno o de la clave) para mostrarla. */
export function answerText(q: Question, a: Answer | undefined) {
  if (a === undefined || a === '') return '(sin respuesta)';
  if (q.type === 'mc') return q.options?.[a as number] ?? '(sin respuesta)';
  if (q.type === 'tf') return a ? 'Verdadero' : 'Falso';
  return String(a);
}

export const sumScores = (scores: Record<string, number>) => Object.values(scores).reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0);

// ---------- Escrituras ----------

export const newId = () => crypto.randomUUID();

export async function createPeriod(name: string) {
  const ref = doc(collection(db!, 'periods'));
  await setDoc(ref, { name: name.trim(), status: 'abierto', publicTable: false, createdAt: Date.now() });
  return ref.id;
}
export const updatePeriod = (pid: string, patch: Partial<Pick<Period, 'name' | 'status' | 'publicTable' | 'closedAt'>>) => updateDoc(doc(db!, 'periods', pid), clean(patch));

/** Guarda el examen y sus respuestas correctas (en documentos separados: los alumnos no pueden leer las respuestas). */
export async function saveExam(exam: Exam, keys: Record<string, QKey>) {
  const b = writeBatch(db!);
  b.set(examRef(exam.id), clean(exam));
  b.set(keyRef(exam.id), clean({ keys }));
  await b.commit();
}
export const setExamStatus = (eid: string, status: ExamStatus) => updateDoc(examRef(eid), { status });

/** Borra el examen con todo lo de adentro (Firestore no borra subcolecciones solo). */
export async function deleteExam(eid: string) {
  const refs = [keyRef(eid)];
  for (const name of ['attempts', 'grades']) (await getDocs(collection(db!, 'exams', eid, name))).forEach((d) => refs.push(d.ref));
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db!);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
  await deleteDoc(examRef(eid));
}

export const submitAttempt = (eid: string, a: Attempt) => setDoc(doc(db!, 'exams', eid, 'attempts', a.uid), clean(a));
export const saveGrade = (eid: string, g: Grade) => setDoc(doc(db!, 'exams', eid, 'grades', g.uid), clean(g));
export const deleteAttempt = (eid: string, uid: string) => deleteDoc(doc(db!, 'exams', eid, 'attempts', uid));

type Student = { uid: string; name: string };
type StandRow = { uid: string; name: string; byExam: Record<string, number>; total: number };
type Op = (b: WriteBatch) => void;

/**
 * Puntos de cada alumno en el periodo, sumando los exámenes CERRADOS (0 si no presentó).
 * `override` permite dar los puntos de un examen que se está cerrando en este mismo momento.
 */
async function standingsRows(periodId: string, exams: Exam[], students: Student[], override?: { examId: string; totals: Map<string, number> }): Promise<StandRow[]> {
  const closed = exams.filter((e) => e.periodId === periodId && e.status === 'cerrado');
  const byUid = new Map(students.map((s) => [s.uid, {} as Record<string, number>]));
  for (const e of closed) {
    let totals: Map<string, number>;
    if (override?.examId === e.id) totals = override.totals;
    else {
      const grades = await getDocs(collection(db!, 'exams', e.id, 'grades'));
      totals = new Map(grades.docs.map((d) => [d.id, (d.data() as Grade).total ?? 0]));
    }
    for (const s of students) byUid.get(s.uid)![e.id] = totals.get(s.uid) ?? 0;
  }
  return students.map((s) => ({ uid: s.uid, name: s.name, byExam: byUid.get(s.uid)!, total: sumScores(byUid.get(s.uid)!) }));
}

const standingOps = (periodId: string, rows: StandRow[]): Op[] => {
  const now = Date.now();
  return rows.map((r) => (b) => b.set(doc(db!, 'periods', periodId, 'standings', r.uid), { uid: r.uid, name: r.name, byExam: r.byExam, total: r.total, updatedAt: now }));
};

/** Guarda en lotes de 400 (el límite de Firestore es 500). Con pocos alumnos todo va en un solo lote, de forma atómica. */
async function commit(ops: Op[]) {
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db!);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
}

/** Reescribe la tabla del periodo completa (así no quedan puntos de exámenes reabiertos o borrados). */
export async function rebuildStandings(periodId: string, exams: Exam[], students: Student[]) {
  await commit(standingOps(periodId, await standingsRows(periodId, exams, students)));
}

/**
 * Cierra un examen: califica automáticamente las entregas que el coach no ha tocado, lo pasa a "cerrado"
 * (desde ahí los alumnos ven su nota) y actualiza la tabla de puntos, todo en el mismo guardado.
 */
export async function closeExam(exam: Exam, keys: Record<string, QKey>, attempts: Attempt[], existing: Grade[], allExams: Exam[], students: Student[]) {
  const graded = new Set(existing.map((g) => g.uid));
  const totals = new Map(existing.map((g) => [g.uid, g.total]));
  const ops: Op[] = [];
  for (const a of attempts) {
    if (graded.has(a.uid)) continue;
    const r = autoGrade(exam, keys, a);
    totals.set(a.uid, r.total);
    ops.push((b) => b.set(doc(db!, 'exams', exam.id, 'grades', a.uid), clean({ uid: a.uid, scores: r.scores, comments: {}, feedback: '', total: r.total, graded: !r.pending, gradedAt: Date.now() } satisfies Grade)));
  }
  ops.push((b) => b.update(examRef(exam.id), { status: 'cerrado' }));
  const rows = await standingsRows(exam.periodId, allExams.map((e) => (e.id === exam.id ? { ...e, status: 'cerrado' as const } : e)), students, { examId: exam.id, totals });
  await commit([...ops, ...standingOps(exam.periodId, rows)]);
}

/** Reabre un examen cerrado: los alumnos dejan de ver su nota y sus puntos salen de la tabla, en el mismo guardado. */
export async function reopenExam(exam: Exam, allExams: Exam[], students: Student[]) {
  const rows = await standingsRows(exam.periodId, allExams.map((e) => (e.id === exam.id ? { ...e, status: 'abierto' as const } : e)), students);
  await commit([(b) => b.update(examRef(exam.id), { status: 'abierto' }), ...standingOps(exam.periodId, rows)]);
}

// ---------- Lecturas en vivo ----------

export function usePeriods() {
  const r = useSnap(() => collection(db!, 'periods'), [], (id, d) => ({ ...(d as Omit<Period, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.createdAt - a.createdAt) ?? null };
}

/** Exámenes visibles para el usuario: el coach ve todos; el alumno solo los abiertos y cerrados. */
export function useExams() {
  const { isAdmin, user } = useAuth();
  const r = useSnap(
    () => (user ? (isAdmin ? collection(db!, 'exams') : query(collection(db!, 'exams'), where('status', 'in', ['abierto', 'cerrado']))) : null),
    [isAdmin, user?.uid],
    (id, d) => ({ ...(d as Omit<Exam, 'id'>), id }),
  );
  return { ...r, data: r.data?.sort((a, b) => b.createdAt - a.createdAt) ?? null };
}

export function useExam(eid: string) {
  const r = useSnap(() => (eid ? examRef(eid) : null), [eid], (id, d) => ({ ...(d as Omit<Exam, 'id'>), id }));
  return { ...r, data: r.data ? (r.data[0] ?? undefined) : null };
}

/** Respuestas correctas; si las reglas no dejan leerlas (examen abierto, o sin `reveal`), data queda en undefined. */
export function useKeys(eid: string) {
  const r = useSnap(() => (eid ? keyRef(eid) : null), [eid], (_id, d) => (d as { keys: Record<string, QKey> }).keys);
  return { ...r, data: r.data ? (r.data[0] ?? {}) : undefined, denied: !!r.error };
}

export const useAttempts = (eid: string) => useSnap(() => (eid ? collection(db!, 'exams', eid, 'attempts') : null), [eid], (_id, d) => d as Attempt);
export const useGrades = (eid: string) => useSnap(() => (eid ? collection(db!, 'exams', eid, 'grades') : null), [eid], (_id, d) => d as Grade);

export function useMyAttempt(eid: string, uid?: string) {
  const r = useSnap(() => (uid ? doc(db!, 'exams', eid, 'attempts', uid) : null), [eid, uid], (_id, d) => d as Attempt);
  return { ...r, data: r.data ? (r.data[0] ?? null) : undefined };
}
export function useMyGrade(eid: string, uid?: string) {
  const r = useSnap(() => (uid ? doc(db!, 'exams', eid, 'grades', uid) : null), [eid, uid], (_id, d) => d as Grade);
  return { ...r, data: r.data ? (r.data[0] ?? null) : undefined, denied: !!r.error };
}

/** Tabla de un periodo: completa para el coach (o si es pública); si no, solo la fila del propio alumno. */
export function useStandings(period: Period | undefined, canSeeAll: boolean, uid?: string) {
  const r = useSnap(
    () => {
      if (!period) return null;
      if (canSeeAll || period.publicTable) return collection(db!, 'periods', period.id, 'standings');
      return uid ? doc(db!, 'periods', period.id, 'standings', uid) : null;
    },
    [period?.id, period?.publicTable, canSeeAll, uid],
    (_id, d) => d as Standing,
  );
  return { ...r, data: r.data?.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)) ?? null };
}


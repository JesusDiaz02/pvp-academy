import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import {
  answerText,
  autoGrade,
  closeExam,
  deleteExam,
  EXAM_STATUS_ES,
  QTYPE_ES,
  rebuildStandings,
  reopenExam,
  setExamStatus,
  submitAttempt,
  useAttempts,
  useExam,
  useExams,
  useGrades,
  useKeys,
  useMyAttempt,
  useMyGrade,
  usePeriods,
  type Answer,
  type Exam,
  type Grade,
  type QKey,
} from '../lib/exams';
import { useCoaches, useProfiles } from '../lib/roles';
import { Loading } from '../components/ui';

export default function ExamView() {
  const { eid = '' } = useParams();
  const { isAdmin } = useAuth();
  const { data: exam, error } = useExam(eid);
  if (error) return <p className="muted">Este examen no está disponible.</p>;
  if (exam === null) return <Loading />;
  if (!exam) return <p>Ese examen no existe.</p>;
  return isAdmin ? <CoachExam exam={exam} /> : <StudentExam exam={exam} />;
}

// ---------------------------------------------------------------- alumno

function StudentExam({ exam }: { exam: Exam }) {
  const { user } = useAuth();
  const { data: attempt } = useMyAttempt(exam.id, user?.uid);
  const { data: grade, denied } = useMyGrade(exam.id, exam.status === 'cerrado' ? user?.uid : undefined);
  const { data: keys } = useKeys(exam.id);
  const { data: periods } = usePeriods();
  const period = periods?.find((p) => p.id === exam.periodId);

  const head = (
    <>
      <Link to="/examenes" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← Exámenes
      </Link>
      <section className="card stack-sm">
        <div className="row-between">
          <h2>{exam.title}</h2>
          <span className={`pill exam-${exam.status}`}>{EXAM_STATUS_ES[exam.status]}</span>
        </div>
        <span className="muted small">
          {period?.name ?? ''} · {exam.questions.length} {exam.questions.length === 1 ? 'pregunta' : 'preguntas'} · {exam.maxPoints} puntos
        </span>
        {exam.description && <p className="small coach-text">{exam.description}</p>}
      </section>
    </>
  );

  if (attempt === undefined) return <div className="stack">{head}<Loading /></div>;

  if (exam.status === 'abierto' && !attempt) return <div className="stack">{head}<TakeExam exam={exam} uid={user!.uid} name={user!.name} /></div>;

  if (exam.status === 'abierto') {
    return (
      <div className="stack">
        {head}
        <section className="card stack-sm">
          <h3>✅ Examen enviado</h3>
          <p className="small">Lo enviaste el {new Date(attempt!.submittedAt).toLocaleString('es')}. Tu nota y las respuestas correctas aparecen cuando el coach cierre el examen.</p>
        </section>
      </div>
    );
  }

  // Cerrado
  if (!attempt) return <div className="stack">{head}<p className="card neg">No presentaste este examen: 0 puntos.</p></div>;
  if (denied || !grade || !grade.graded) {
    return (
      <div className="stack">
        {head}
        <section className="card">
          <h3>En calificación…</h3>
          <p className="small muted">El coach todavía está calificando tu examen. Vuelve más tarde.</p>
        </section>
      </div>
    );
  }
  return (
    <div className="stack">
      {head}
      <Result exam={exam} attempt={attempt} grade={grade} keys={keys} />
    </div>
  );
}

function TakeExam({ exam, uid, name }: { exam: Exam; uid: string; name: string }) {
  const storeKey = `pvp-academy.exam.${exam.id}.${uid}`;
  const [answers, setAnswers] = useState<Record<string, Answer>>(() => {
    try {
      return JSON.parse(localStorage.getItem(storeKey) ?? '{}');
    } catch {
      return {};
    }
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  // Las respuestas se guardan en el teléfono mientras escribes, por si se cierra la app
  useEffect(() => localStorage.setItem(storeKey, JSON.stringify(answers)), [answers, storeKey]);
  const set = (id: string, v: Answer) => setAnswers((a) => ({ ...a, [id]: v }));
  const answered = exam.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;

  const send = async () => {
    const missing = exam.questions.length - answered;
    if (!confirm(`${missing ? `Te faltan ${missing} sin responder. ` : ''}¿Enviar el examen? No podrás cambiar tus respuestas.`)) return;
    setBusy(true);
    setErr('');
    try {
      await submitAttempt(exam.id, { uid, name, answers, submittedAt: Date.now() });
      localStorage.removeItem(storeKey);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {exam.questions.map((q, i) => (
        <section key={q.id} className="card stack-sm qcard">
          <div className="row-between">
            <strong>
              {i + 1}. <span className="qtext">{q.text}</span>
            </strong>
            <span className="pill">{q.points} pts</span>
          </div>
          {q.type === 'mc' && (
            <div className="stack-sm">
              {q.options?.map((o, k) => (
                <label key={k} className={`opt ${answers[q.id] === k ? 'on' : ''}`}>
                  <input type="radio" name={q.id} checked={answers[q.id] === k} onChange={() => set(q.id, k)} /> {o}
                </label>
              ))}
            </div>
          )}
          {q.type === 'tf' && (
            <div className="stack-sm">
              {[true, false].map((v) => (
                <label key={String(v)} className={`opt ${answers[q.id] === v ? 'on' : ''}`}>
                  <input type="radio" name={q.id} checked={answers[q.id] === v} onChange={() => set(q.id, v)} /> {v ? 'Verdadero' : 'Falso'}
                </label>
              ))}
            </div>
          )}
          {q.type === 'short' && <input value={String(answers[q.id] ?? '')} placeholder="Tu respuesta" onChange={(e) => set(q.id, e.target.value)} aria-label={`Respuesta ${i + 1}`} />}
          {q.type === 'long' && <textarea rows={5} value={String(answers[q.id] ?? '')} placeholder="Escribe tu respuesta" onChange={(e) => set(q.id, e.target.value)} aria-label={`Respuesta ${i + 1}`} />}
        </section>
      ))}
      <p className="muted small">
        {answered} de {exam.questions.length} respondidas. Solo puedes enviarlo una vez.
      </p>
      {err && <p className="error small">{err}</p>}
      <button className="btn" disabled={busy} onClick={send}>
        Enviar examen
      </button>
    </div>
  );
}

/** Resultado del alumno: puntos por pregunta, comentarios y (si el coach lo permite) las respuestas correctas. */
function Result({ exam, attempt, grade, keys }: { exam: Exam; attempt: { answers: Record<string, Answer> }; grade: Grade; keys?: Record<string, QKey> }) {
  return (
    <div className="stack">
      <section className="card stack-sm result-head">
        <span className="muted small">Tu nota</span>
        <p className="big">
          {grade.total} / {exam.maxPoints}
        </p>
        {grade.feedback && <p className="coach-text small">💬 {grade.feedback}</p>}
      </section>
      {exam.questions.map((q, i) => {
        const pts = grade.scores[q.id] ?? 0;
        const key = keys?.[q.id];
        return (
          <section key={q.id} className="card stack-sm qcard">
            <div className="row-between">
              <strong>
                {i + 1}. <span className="qtext">{q.text}</span>
              </strong>
              <span className={`pill ${pts >= q.points ? 'up' : pts > 0 ? '' : 'down'}`}>
                {pts} / {q.points}
              </span>
            </div>
            <p className="small">
              <span className="muted">Tu respuesta: </span>
              {answerText(q, attempt.answers[q.id])}
            </p>
            {key && (q.type === 'mc' || q.type === 'tf') && key.correct !== undefined && (
              <p className="small pos">
                <span className="muted">Correcta: </span>
                {answerText(q, key.correct)}
              </p>
            )}
            {key?.accepted?.length ? (
              <p className="small pos">
                <span className="muted">Respuestas aceptadas: </span>
                {key.accepted.join(' · ')}
              </p>
            ) : null}
            {grade.comments[q.id] && <p className="small coach-text">💬 {grade.comments[q.id]}</p>}
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- coach

function CoachExam({ exam }: { exam: Exam }) {
  const nav = useNavigate();
  const { data: attempts } = useAttempts(exam.id);
  const { data: grades } = useGrades(exam.id);
  const { data: keys } = useKeys(exam.id);
  const { data: allExams } = useExams();
  const { data: periods } = usePeriods();
  const { items: profiles } = useProfiles();
  const { items: coaches } = useCoaches();
  const [busy, setBusy] = useState(false);
  const period = periods?.find((p) => p.id === exam.periodId);

  const students = useMemo(() => {
    const coachIds = new Set((coaches ?? []).map((c) => c.uid));
    return (profiles ?? []).filter((p) => !coachIds.has(p.uid)).map((p) => ({ uid: p.uid, name: p.nickname || p.name }));
  }, [profiles, coaches]);
  const gradeOf = new Map((grades ?? []).map((g) => [g.uid, g]));
  const submitted = new Set((attempts ?? []).map((a) => a.uid));
  const missing = students.filter((s) => !submitted.has(s.uid));
  const hasAttempts = (attempts?.length ?? 0) > 0;
  const pendingManual = (attempts ?? []).filter((a) => !gradeOf.get(a.uid)?.graded).length;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const loaded = !!attempts && !!grades && !!allExams && keys !== undefined;

  const close = () =>
    run(async () => {
      const toGrade = (attempts ?? []).filter((a) => !gradeOf.get(a.uid)?.graded);
      const unresolved = toGrade.filter((a) => autoGrade(exam, keys!, a).pending).length;
      const note = unresolved ? `\n\nHay ${unresolved} ${unresolved === 1 ? 'entrega' : 'entregas'} con preguntas sin calificar: sus alumnos verán "en calificación" hasta que las califiques.` : '';
      if (!confirm(`¿Cerrar "${exam.title}"? Los alumnos ya no podrán enviarlo y verán su nota.${note}`)) return;
      await closeExam(exam, keys!, attempts!, grades!, allExams!, students);
    });
  const reopen = () =>
    run(async () => {
      if (!confirm('¿Reabrir el examen? Los alumnos dejan de ver su nota y los puntos de este examen se quitan de la tabla hasta que lo vuelvas a cerrar.')) return;
      await reopenExam(exam, allExams!, students);
    });
  const remove = () =>
    run(async () => {
      if (!confirm(`¿Borrar "${exam.title}" con todas sus entregas y calificaciones? No se puede deshacer.`)) return;
      await deleteExam(exam.id);
      if (exam.status === 'cerrado') await rebuildStandings(exam.periodId, (allExams ?? []).filter((e) => e.id !== exam.id), students);
      nav('/examenes');
    });

  return (
    <div className="stack">
      <Link to="/examenes" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← Exámenes
      </Link>
      <section className="card stack-sm">
        <div className="row-between">
          <h2>{exam.title}</h2>
          <span className={`pill exam-${exam.status}`}>{EXAM_STATUS_ES[exam.status]}</span>
        </div>
        <span className="muted small">
          {period?.name ?? 'Sin periodo'} · {exam.questions.length} preguntas · {exam.maxPoints} puntos · {exam.reveal ? 'muestra respuestas al cerrar' : 'no muestra respuestas'}
        </span>
        {exam.description && <p className="small coach-text">{exam.description}</p>}
        <div className="row-between coachbar">
          {exam.status === 'borrador' && (
            <>
              <button className="btn small" disabled={busy} onClick={() => run(() => setExamStatus(exam.id, 'abierto'))}>
                ▶ Abrir examen
              </button>
              <Link to={`/examenes/${exam.id}/editar`} className="btn ghost small">
                Editar
              </Link>
            </>
          )}
          {exam.status === 'abierto' && (
            <>
              <button className="btn small" disabled={busy || !loaded} onClick={close}>
                🏁 Cerrar examen
              </button>
              {!hasAttempts && (
                <Link to={`/examenes/${exam.id}/editar`} className="btn ghost small">
                  Editar
                </Link>
              )}
            </>
          )}
          {exam.status === 'cerrado' && (
            <button className="btn ghost small" disabled={busy || !loaded} onClick={reopen}>
              Reabrir
            </button>
          )}
          <button className="btn danger small" disabled={busy || !loaded} onClick={remove}>
            Borrar
          </button>
        </div>
      </section>

      <section className="card stack-sm">
        <h3>Entregas ({attempts?.length ?? 0})</h3>
        {exam.status === 'abierto' && hasAttempts && pendingManual > 0 && <p className="muted small">Puedes ir calificando ahora; los alumnos verán su nota cuando cierres el examen.</p>}
        {!attempts ? (
          <Loading />
        ) : attempts.length === 0 ? (
          <p className="muted small">Nadie ha enviado el examen todavía.</p>
        ) : (
          [...attempts]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((a) => {
              const g = gradeOf.get(a.uid);
              return (
                <div key={a.uid} className="row-between entryrow">
                  <span>
                    <strong>{a.name}</strong>
                    <br />
                    <span className="muted small">{new Date(a.submittedAt).toLocaleString('es')}</span>
                  </span>
                  <span className="entry-actions">
                    {g?.graded ? (
                      <span className="pill up">
                        {g.total} / {exam.maxPoints}
                      </span>
                    ) : (
                      <span className="pill warn">Sin calificar</span>
                    )}
                    <Link to={`/examenes/${exam.id}/calificar/${a.uid}`} className="btn small">
                      {g?.graded ? 'Revisar' : 'Calificar'}
                    </Link>
                  </span>
                </div>
              );
            })
        )}
        {exam.status !== 'borrador' && missing.length > 0 && (
          <p className="muted small">
            Sin entregar ({missing.length}): {missing.map((m) => m.name).join(', ')}
          </p>
        )}
      </section>

      <details className="card">
        <summary>Ver preguntas y respuestas correctas</summary>
        <div className="stack-sm" style={{ marginTop: '.6rem' }}>
          {exam.questions.map((q, i) => {
            const key = keys?.[q.id];
            return (
              <div key={q.id} className="small">
                <strong>
                  {i + 1}. {q.text}
                </strong>{' '}
                <span className="muted">
                  ({QTYPE_ES[q.type]} · {q.points} pts)
                </span>
                <div className="pos">
                  {q.type === 'mc' && key?.correct !== undefined && `Correcta: ${answerText(q, key.correct)}`}
                  {q.type === 'tf' && key?.correct !== undefined && `Correcta: ${answerText(q, key.correct)}`}
                  {q.type === 'short' && (key?.accepted?.length ? `Aceptadas: ${key.accepted.join(' · ')}` : <span className="muted">La calificas tú</span>)}
                  {q.type === 'long' && <span className="muted">La calificas tú</span>}
                </div>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}

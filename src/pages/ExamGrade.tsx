import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { answerText, autoScore, needsManual, QTYPE_ES, rebuildStandings, saveGrade, sumScores, useAttempts, useExam, useExams, useGrades, useKeys, type Grade } from '../lib/exams';
import { useCoaches, useProfiles } from '../lib/roles';
import { Loading } from '../components/ui';

/** El coach califica la entrega de un alumno: lo automático ya viene puesto, y puede cambiarlo. */
export default function ExamGrade() {
  const { eid = '', uid = '' } = useParams();
  const nav = useNavigate();
  const { isStaff } = useAuth();
  const { data: exam, error } = useExam(eid);
  const { data: keys } = useKeys(eid);
  const { data: attempts } = useAttempts(eid);
  const { data: grades } = useGrades(eid);
  const { data: allExams } = useExams();
  const { items: profiles } = useProfiles();
  const { items: coaches } = useCoaches();
  const [scores, setScores] = useState<Record<string, string>>({});
  const [comments, setComments] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const initFor = useRef<string | undefined>(undefined);

  const attempt = attempts?.find((a) => a.uid === uid);
  const grade = grades?.find((g) => g.uid === uid);
  const ready = !!exam && keys !== undefined && !!attempts && !!grades;

  // Puntos iniciales: lo ya guardado, o la calificación automática. Se carga una vez por alumno.
  useEffect(() => {
    if (!ready || !attempt || initFor.current === uid) return;
    initFor.current = uid;
    const s: Record<string, string> = {};
    for (const q of exam!.questions) {
      const saved = grade?.scores[q.id];
      const auto = autoScore(q, keys![q.id], attempt.answers[q.id]).score;
      const v = saved ?? auto;
      if (v !== null && v !== undefined) s[q.id] = String(v);
    }
    setScores(s);
    setComments(grade?.comments ?? {});
    setFeedback(grade?.feedback ?? '');
  }, [ready, attempt, grade, exam, keys, uid]);

  const students = useMemo(() => {
    const coachIds = new Set((coaches ?? []).map((c) => c.uid));
    return (profiles ?? []).filter((p) => !coachIds.has(p.uid)).map((p) => ({ uid: p.uid, name: p.nickname || p.name }));
  }, [profiles, coaches]);

  if (!isStaff) return <p className="muted">Esta sección es solo para coaches.</p>;
  if (error || exam === undefined) return <p>Ese examen no existe.</p>;
  if (!ready) return <Loading />;
  if (!attempt) return <p>Ese alumno no ha entregado este examen.</p>;

  const num = (id: string) => (scores[id] === undefined || scores[id] === '' ? undefined : Number(scores[id]));
  const clamp = (q: { id: string; points: number }) => Math.min(Math.max(num(q.id) ?? 0, 0), q.points);
  const total = exam!.questions.reduce((s, q) => s + clamp(q), 0);
  const missing = exam!.questions.filter((q) => num(q.id) === undefined);

  const save = async () => {
    if (missing.length && !confirm(`Quedan ${missing.length} ${missing.length === 1 ? 'pregunta' : 'preguntas'} sin puntaje. Se guardará como "sin calificar" y el alumno no verá su nota hasta que termines. ¿Guardar?`)) return;
    setBusy(true);
    setMsg('');
    try {
      const sc: Record<string, number> = {};
      for (const q of exam!.questions) if (num(q.id) !== undefined) sc[q.id] = clamp(q);
      const g: Grade = {
        uid,
        scores: sc,
        comments: Object.fromEntries(Object.entries(comments).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()])),
        feedback: feedback.trim(),
        total: sumScores(sc),
        graded: missing.length === 0,
        gradedAt: Date.now(),
      };
      await saveGrade(eid, g);
      // Si el examen ya está cerrado, la tabla de puntos se actualiza al momento
      if (exam!.status === 'cerrado') await rebuildStandings(exam!.periodId, allExams ?? [exam!], students);
      const gradedUids = new Set((grades ?? []).filter((x) => x.graded).map((x) => x.uid));
      if (g.graded) gradedUids.add(uid);
      const next = attempts!.find((a) => a.uid !== uid && !gradedUids.has(a.uid));
      nav(next ? `/examenes/${eid}/calificar/${next.uid}` : `/examenes/${eid}`);
      setBusy(false); // la pantalla se reutiliza para el siguiente alumno
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Link to={`/examenes/${eid}`} className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← {exam!.title}
      </Link>
      <section className="card stack-sm">
        <h2>{attempt.name}</h2>
        <span className="muted small">Enviado el {new Date(attempt.submittedAt).toLocaleString('es')}</span>
        <p className="big">
          {total} / {exam!.maxPoints}
        </p>
        {grade?.graded && <span className="pill up" style={{ alignSelf: 'flex-start' }}>Ya calificado</span>}
      </section>

      {exam!.questions.map((q, i) => {
        const key = keys![q.id];
        const answer = attempt.answers[q.id];
        const auto = autoScore(q, key, answer);
        const manual = needsManual(q, key) && auto.score === null;
        return (
          <section key={q.id} className="card stack-sm qcard">
            <div className="row-between">
              <strong>
                {i + 1}. <span className="qtext">{q.text}</span>
              </strong>
              <span className="small muted">{QTYPE_ES[q.type]}</span>
            </div>
            <p className="small">
              <span className="muted">Respondió: </span>
              <span className="answer">{answerText(q, answer)}</span>
            </p>
            {(q.type === 'mc' || q.type === 'tf') && key?.correct !== undefined && (
              <p className="small pos">
                <span className="muted">Correcta: </span>
                {answerText(q, key.correct)}
              </p>
            )}
            {q.type === 'short' && key?.accepted?.length ? (
              <p className="small pos">
                <span className="muted">Aceptadas: </span>
                {key.accepted.join(' · ')}
              </p>
            ) : null}
            {manual && <p className="small warn-text">✍️ La calificas tú.</p>}
            {auto.review && <p className="small warn-text">⚠ No coincide con las respuestas aceptadas: revísala (puede ser un sinónimo o un error de tipeo).</p>}
            {!manual && !auto.review && auto.score !== null && num(q.id) === auto.score && <p className="small muted">Calificada automáticamente.</p>}
            <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.6rem' }}>
              <label className="field" style={{ maxWidth: '8rem' }}>
                <span className="small">Puntos (máx. {q.points})</span>
                <input type="number" min={0} max={q.points} step={0.5} value={scores[q.id] ?? ''} onChange={(e) => setScores({ ...scores, [q.id]: e.target.value })} aria-label={`Puntos de la pregunta ${i + 1}`} />
              </label>
              <button type="button" className="btn ghost small" onClick={() => setScores({ ...scores, [q.id]: String(q.points) })}>
                Completo
              </button>
              <button type="button" className="btn ghost small" onClick={() => setScores({ ...scores, [q.id]: '0' })}>
                0
              </button>
            </div>
            <input value={comments[q.id] ?? ''} placeholder="Comentario para el alumno (opcional)" onChange={(e) => setComments({ ...comments, [q.id]: e.target.value })} aria-label={`Comentario de la pregunta ${i + 1}`} />
          </section>
        );
      })}

      <section className="card stack-sm">
        <label className="field">
          <span className="small">Comentario general para el alumno (opcional)</span>
          <textarea rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
        </label>
      </section>
      {msg && <p className="error small">{msg}</p>}
      <button className="btn" disabled={busy} onClick={save}>
        Guardar calificación
      </button>
    </div>
  );
}

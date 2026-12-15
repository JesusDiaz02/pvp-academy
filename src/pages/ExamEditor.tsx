import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { createPeriod, newId, QTYPE_ES, saveExam, useAttempts, useExam, useKeys, usePeriods, type Exam, type ExamStatus, type QKey, type QType, type Question } from '../lib/exams';
import { Loading } from '../components/ui';

/** Pregunta en edición: números y listas como texto/arrays para poder escribirlos. */
type Draft = { id: string; type: QType; text: string; points: string; options: string[]; correct: number | boolean | null; accepted: string };

const blank = (type: QType): Draft => ({ id: newId(), type, text: '', points: type === 'long' ? '5' : '1', options: type === 'mc' ? ['', '', ''] : [], correct: null, accepted: '' });

function toDraft(q: Question, key?: QKey): Draft {
  return { id: q.id, type: q.type, text: q.text, points: String(q.points), options: q.options ?? [], correct: key?.correct ?? null, accepted: (key?.accepted ?? []).join('\n') };
}

/** Devuelve el primer problema del examen, o '' si está listo para guardar. */
function validate(title: string, periodId: string, qs: Draft[]) {
  if (!title.trim()) return 'Ponle un título al examen.';
  if (!periodId) return 'Elige un periodo (o crea uno).';
  if (qs.length === 0) return 'Agrega al menos una pregunta.';
  for (const [i, q] of qs.entries()) {
    const n = `Pregunta ${i + 1}`;
    if (!q.text.trim()) return `${n}: escribe el enunciado.`;
    const pts = Number(q.points);
    if (!(pts > 0)) return `${n}: los puntos deben ser mayores que 0.`;
    if (q.type === 'mc') {
      if (q.options.filter((o) => o.trim()).length < 2) return `${n}: necesita al menos 2 opciones.`;
      if (typeof q.correct !== 'number' || !q.options[q.correct]?.trim()) return `${n}: marca cuál es la opción correcta.`;
    }
    if (q.type === 'tf' && typeof q.correct !== 'boolean') return `${n}: marca si es verdadero o falso.`;
  }
  return '';
}

export default function ExamEditor() {
  const { eid } = useParams();
  const editing = !!eid;
  const nav = useNavigate();
  const { user, isAdmin } = useAuth();
  const { data: exam, error } = useExam(eid ?? '');
  const { data: keys } = useKeys(eid ?? '');
  const { data: attempts } = useAttempts(eid ?? '');
  const { data: periods } = usePeriods();
  const [loaded, setLoaded] = useState(!editing);
  const [id] = useState(() => eid ?? newId());
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [reveal, setReveal] = useState(true);
  const [qs, setQs] = useState<Draft[]>([]);
  const [status, setStatus] = useState<ExamStatus>('borrador');
  const [createdAt, setCreatedAt] = useState(() => Date.now());
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [newPeriod, setNewPeriod] = useState('');

  // Al editar, se carga el examen una sola vez
  useEffect(() => {
    if (loaded || !exam || keys === undefined) return;
    setTitle(exam.title);
    setDescription(exam.description ?? '');
    setPeriodId(exam.periodId);
    setReveal(exam.reveal);
    setStatus(exam.status);
    setCreatedAt(exam.createdAt);
    setQs(exam.questions.map((q) => toDraft(q, keys[q.id])));
    setLoaded(true);
  }, [exam, keys, loaded]);

  // Nuevo examen: por defecto, el periodo abierto más reciente
  useEffect(() => {
    if (!editing && !periodId && periods) setPeriodId(periods.find((p) => p.status === 'abierto')?.id ?? '');
  }, [editing, periodId, periods]);

  if (!isAdmin) return <p className="muted">Esta sección es solo para coaches.</p>;
  if (editing && exam === undefined) return <p>Ese examen no existe.</p>;
  if (!loaded || !periods) return <Loading error={error} />;

  const locked = editing && (attempts?.length ?? 0) > 0;
  const openPeriods = periods.filter((p) => p.status === 'abierto' || p.id === periodId);
  const update = (i: number, patch: Partial<Draft>) => setQs(qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= qs.length) return;
    const next = [...qs];
    [next[i], next[j]] = [next[j], next[i]];
    setQs(next);
  };
  const total = qs.reduce((s, q) => s + (Number(q.points) > 0 ? Number(q.points) : 0), 0);

  const save = async (target: ExamStatus) => {
    const problem = validate(title, periodId, qs);
    if (problem) return setMsg(`⚠️ ${problem}`);
    setBusy(true);
    setMsg('');
    try {
      const questions: Question[] = [];
      const keyMap: Record<string, QKey> = {};
      for (const q of qs) {
        const options = q.type === 'mc' ? q.options.map((o) => o.trim()) : undefined;
        questions.push({ id: q.id, type: q.type, text: q.text.trim(), points: Number(q.points), ...(options ? { options } : {}) });
        if (q.type === 'mc' || q.type === 'tf') keyMap[q.id] = { correct: q.correct as number | boolean };
        else if (q.type === 'short') {
          const accepted = q.accepted.split('\n').map((a) => a.trim()).filter(Boolean);
          if (accepted.length) keyMap[q.id] = { accepted };
        }
      }
      const exam: Exam = { id, title: title.trim(), description: description.trim() || undefined, periodId, status: target, questions, maxPoints: total, reveal, createdBy: user!.uid, createdAt };
      await saveExam(exam, keyMap);
      nav(`/examenes/${id}`, { replace: true });
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Link to={editing ? `/examenes/${id}` : '/examenes'} className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← {editing ? 'Examen' : 'Exámenes'}
      </Link>
      <h2>{editing ? 'Editar examen' : 'Nuevo examen'}</h2>
      {locked && <p className="small warnbox">Este examen ya tiene entregas, así que no se puede editar (cambiaría lo que respondieron). Si hay un error, califícalo a mano.</p>}

      <section className="card stack-sm">
        <input className="title-input" placeholder="Título (ej. Examen 1: tipos y ataques)" value={title} disabled={locked} onChange={(e) => setTitle(e.target.value)} />
        <textarea rows={2} placeholder="Instrucciones (opcional)" value={description} disabled={locked} onChange={(e) => setDescription(e.target.value)} />
        <label className="field">
          <span className="small">Periodo</span>
          <select value={periodId} disabled={locked} onChange={(e) => setPeriodId(e.target.value)}>
            <option value="">— elige un periodo —</option>
            {openPeriods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        {!locked && (
          <form
            className="row-between"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newPeriod.trim()) return;
              setPeriodId(await createPeriod(newPeriod));
              setNewPeriod('');
            }}
          >
            <input placeholder="…o crea un periodo nuevo" value={newPeriod} onChange={(e) => setNewPeriod(e.target.value)} style={{ flex: 1 }} />
            <button className="btn ghost small" disabled={!newPeriod.trim()}>
              Crear
            </button>
          </form>
        )}
        <label className="check small">
          <input type="checkbox" checked={reveal} disabled={locked} onChange={(e) => setReveal(e.target.checked)} />
          Al cerrar el examen, mostrar a los alumnos las respuestas correctas
        </label>
      </section>

      {qs.map((q, i) => (
        <section key={q.id} className="card stack-sm qcard">
          <div className="row-between">
            <strong>Pregunta {i + 1}</strong>
            <span className="small muted">{QTYPE_ES[q.type]}</span>
            {!locked && (
              <span>
                <button type="button" className="btn ghost small" aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>{' '}
                <button type="button" className="btn ghost small" aria-label="Bajar" disabled={i === qs.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>{' '}
                <button type="button" className="btn ghost small" aria-label="Quitar pregunta" onClick={() => setQs(qs.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </span>
            )}
          </div>
          <textarea rows={2} placeholder="Enunciado" value={q.text} disabled={locked} onChange={(e) => update(i, { text: e.target.value })} aria-label={`Enunciado de la pregunta ${i + 1}`} />
          <label className="field" style={{ maxWidth: '9rem' }}>
            <span className="small">Puntos</span>
            <input type="number" min={0.5} step={0.5} value={q.points} disabled={locked} onChange={(e) => update(i, { points: e.target.value })} aria-label={`Puntos de la pregunta ${i + 1}`} />
          </label>

          {q.type === 'mc' && (
            <div className="stack-sm">
              <span className="small muted">Opciones (marca la correcta)</span>
              {q.options.map((o, k) => (
                <div key={k} className="optrow">
                  <input type="radio" name={`correct-${q.id}`} checked={q.correct === k} disabled={locked} onChange={() => update(i, { correct: k })} aria-label={`Opción ${k + 1} es la correcta`} />
                  <input value={o} placeholder={`Opción ${k + 1}`} disabled={locked} onChange={(e) => update(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} aria-label={`Texto de la opción ${k + 1} de la pregunta ${i + 1}`} />
                  {!locked && q.options.length > 2 && (
                    <button
                      type="button"
                      className="btn ghost small"
                      aria-label="Quitar opción"
                      onClick={() => update(i, { options: q.options.filter((_, j) => j !== k), correct: q.correct === k ? null : typeof q.correct === 'number' && q.correct > k ? q.correct - 1 : q.correct })}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              {!locked && q.options.length < 6 && (
                <button type="button" className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => update(i, { options: [...q.options, ''] })}>
                  + Opción
                </button>
              )}
            </div>
          )}
          {q.type === 'tf' && (
            <div className="optrow">
              <label className="check">
                <input type="radio" name={`tf-${q.id}`} checked={q.correct === true} disabled={locked} onChange={() => update(i, { correct: true })} /> Verdadero
              </label>
              <label className="check">
                <input type="radio" name={`tf-${q.id}`} checked={q.correct === false} disabled={locked} onChange={() => update(i, { correct: false })} /> Falso
              </label>
            </div>
          )}
          {q.type === 'short' && (
            <label className="field">
              <span className="small">Respuestas aceptadas (una por línea)</span>
              <textarea rows={2} value={q.accepted} disabled={locked} onChange={(e) => update(i, { accepted: e.target.value })} placeholder={'Si lo dejas vacío, la calificas tú.\nSi las pones, se califica sola (sin importar mayúsculas ni tildes).'} aria-label={`Respuestas aceptadas de la pregunta ${i + 1}`} />
            </label>
          )}
          {q.type === 'long' && <p className="muted small">Esta pregunta la calificas tú, con puntos parciales y un comentario.</p>}
        </section>
      ))}

      {!locked && (
        <section className="card stack-sm">
          <strong className="small">Agregar pregunta</strong>
          <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.4rem' }}>
            {(['mc', 'tf', 'short', 'long'] as QType[]).map((t) => (
              <button key={t} type="button" className="btn ghost small" onClick={() => setQs([...qs, blank(t)])}>
                + {QTYPE_ES[t]}
              </button>
            ))}
          </div>
        </section>
      )}

      <p className="muted small">
        {qs.length} {qs.length === 1 ? 'pregunta' : 'preguntas'} · {total} puntos en total
      </p>
      {msg && <p className="error small">{msg}</p>}
      {!locked && (
        <div className="row-between">
          {status === 'borrador' && (
            <>
              <button className="btn ghost" disabled={busy} onClick={() => save('borrador')}>
                Guardar borrador
              </button>
              <button className="btn" disabled={busy} onClick={() => save('abierto')}>
                Guardar y abrir examen
              </button>
            </>
          )}
          {status === 'abierto' && (
            <>
              <button className="btn ghost" disabled={busy} onClick={() => save('borrador')}>
                Guardar y volver a borrador
              </button>
              <button className="btn" disabled={busy} onClick={() => save('abierto')}>
                Guardar
              </button>
            </>
          )}
          {status === 'cerrado' && (
            <button className="btn" disabled={busy} onClick={() => save('cerrado')}>
              Guardar
            </button>
          )}
        </div>
      )}
    </div>
  );
}

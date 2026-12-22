import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useExams, useGrades } from '../lib/exams';
import { RULES, SESSION_STATUS_ES, diffSession, findDuplicate, lateParticipants, matchPointsOf, nextFreeNumber, sessionIssues, type EventStatus, type SessionStatus } from '../lib/season';
import { deleteSessionDoc, ensureSeason, saveSession, type AuditEntry, type SessionDoc } from '../lib/seasonData';
import { fmtDay, todayIso, useSeasonBundle } from '../lib/seasonBundle';
import { Loading } from '../components/ui';
import EntryEditor from '../components/liga/EntryEditor';

const ASPECTS = ['Comprensión del tema', 'Atención y participación', 'Identificación de situaciones', 'Toma de decisiones', 'Aplicación de los conocimientos'];
const GRADE_OPTIONS = Array.from({ length: RULES.gradeMax / RULES.gradeStep + 1 }, (_, i) => i * RULES.gradeStep);
const fmt = (n: number) => String(n).replace('.', ',');
const newId = () => crypto.randomUUID();

/** Una sesión de la liga: datos, asistencia, taller y notas, torneo semanal y publicación. */
export default function LigaSession() {
  const { sid } = useParams();
  const isNew = !sid;
  const nav = useNavigate();
  const [qs] = useSearchParams();
  const { user, isAdmin, isTeacher, isStaff } = useAuth();
  const { season, bundle, loaded, error, republish } = useSeasonBundle();
  const { data: exams } = useExams();
  const [draft, setDraft] = useState<SessionDoc | null>(null);
  const [reason, setReason] = useState('');
  const [evidence, setEvidence] = useState('');
  // Al crear una sesión la app cambia de página: el mensaje de confirmación viaja en el estado de la navegación
  const location = useLocation();
  const [msg, setMsg] = useState<string>((location.state as { msg?: string } | null)?.msg ?? '');
  const [busy, setBusy] = useState(false);
  const [openRubric, setOpenRubric] = useState<string>();
  const examId = draft?.workshop?.examId ?? '';
  const { data: examGrades } = useGrades(examId);

  const original = bundle?.sessions.find((s) => s.id === sid);
  // La sesión se carga una sola vez (así lo que escribes no se pisa con las lecturas en vivo)
  useEffect(() => {
    if (!bundle || draft || !user) return;
    if (isNew) {
      // Jornada anterior sin fecha: se deja vacía para obligar a poner la fecha real
      const date = qs.get('fecha') ?? (qs.get('historica') ? '' : todayIso());
      const n = Number(qs.get('n')) || nextFreeNumber(bundle.sessions) || 1;
      setDraft({
        id: newId(),
        number: n,
        date,
        status: 'borrador',
        attendance: {},
        grades: {},
        weekly: { status: 'pendiente', entries: [] },
        workshop: { title: '' },
        historic: date < todayIso(),
        createdAt: Date.now(),
        createdBy: user.uid,
        updatedAt: Date.now(),
        updatedBy: user.uid,
      });
    } else if (original) {
      setDraft(structuredClone(original));
    }
  }, [bundle, draft, isNew, original, qs, user]);

  // Si la temporada todavía no existe, el administrador la crea
  useEffect(() => {
    if (isAdmin && user && season === undefined) ensureSeason(user.uid).catch(() => {});
  }, [isAdmin, user, season]);

  const roster = useMemo(() => (bundle?.roster ?? []).filter((p) => p.active), [bundle]);
  const nameOf = (uid: string) => bundle?.roster.find((p) => p.uid === uid)?.name ?? uid;
  const issues = useMemo(() => (draft ? sessionIssues(draft, roster) : { errors: [], warnings: [] }), [draft, roster]);
  const dup = draft && bundle ? findDuplicate(bundle.sessions, { number: draft.number, date: draft.date }, draft.id) : undefined;
  const exam = exams?.find((e) => e.id === examId);

  if (error) return <p className="muted">No tienes acceso a esta sección.</p>;
  if (!isStaff) return <p className="muted">Esta sección es solo para el equipo (administrador o docente).</p>;
  if (!loaded || !bundle) return <Loading />;
  if (season === undefined) return <p className="muted">La temporada todavía no está configurada.</p>;
  if (isNew && !isAdmin) return <p className="muted">Solo el administrador puede crear sesiones.</p>;
  if (!isNew && !original && !draft) return <p>Esa sesión no existe.</p>;
  if (!draft) return <Loading />;

  const wasPublished = original?.status === 'publicada';
  // Jugadores inscritos después de esta sesión a los que se les agrega participación: se exige evidencia
  const late = lateParticipants(draft, original, roster);
  const patch = (p: Partial<SessionDoc>) => setDraft({ ...draft, ...p });
  const canAll = isAdmin; // el docente solo toca el taller y las notas
  const taller = isStaff;
  const present = roster.filter((p) => draft.attendance[p.uid] === true);

  const setAttendance = (uid: string, on: boolean) => {
    const grades = { ...draft.grades };
    const rubric = { ...(draft.rubric ?? {}) };
    if (!on) {
      delete grades[uid]; // sin asistencia no hay nota de taller
      delete rubric[uid];
    }
    patch({ attendance: { ...draft.attendance, [uid]: on }, grades, rubric });
  };
  const setGrade = (uid: string, v: string) => {
    const grades = { ...draft.grades };
    if (v === '') delete grades[uid];
    else grades[uid] = Number(v);
    patch({ grades });
  };
  const setRubric = (uid: string, i: number, v: number) => {
    const r = [...(draft.rubric?.[uid] ?? [0, 0, 0, 0, 0])];
    r[i] = v;
    patch({ rubric: { ...(draft.rubric ?? {}), [uid]: r }, grades: { ...draft.grades, [uid]: r.reduce((s, x) => s + x, 0) } });
  };
  const suggested = (uid: string) => {
    const g = examGrades?.find((x) => x.uid === uid);
    if (!g || !exam || !exam.maxPoints) return undefined;
    return Math.min(RULES.gradeMax, Math.max(0, Math.round(((g.total / exam.maxPoints) * RULES.gradeMax) / RULES.gradeStep) * RULES.gradeStep));
  };

  /** Guarda la sesión con el estado indicado; las correcciones a una sesión publicada exigen motivo y quedan en el historial. */
  const save = async (target: SessionStatus) => {
    setMsg('');
    const publishing = target === 'publicada';
    if (isNew && dup) return setMsg(`⚠️ Ya existe la sesión ${dup.number} del ${fmtDay(dup.date)}: ábrela para completarla en vez de crear otra.`);
    if (canAll && publishing && issues.errors.length) return setMsg(`⚠️ No se puede publicar: ${issues.errors[0]}`);
    if (!isNew && dup) return setMsg(`⚠️ La sesión ${dup.number} ya usa ese número o esa fecha.`);
    if (wasPublished && !reason.trim()) return setMsg('⚠️ Escribe el motivo de la corrección: queda en el historial.');
    if (late.length && !evidence.trim()) return setMsg('⚠️ Escribe la evidencia de que participaron antes de inscribirse: no se registran actividades sin ella.');
    setBusy(true);
    try {
      const now = Date.now();
      const status = canAll ? target : (original?.status ?? 'borrador');
      let next: SessionDoc = { ...draft, status, historic: isNew ? draft.date < todayIso() : draft.historic, updatedAt: now, updatedBy: user!.uid };
      if (status === 'publicada' && !wasPublished) next = { ...next, publishedAt: now, publishedBy: user!.uid };
      const base = { at: now, by: user!.uid, byName: user!.name, sessionNumber: next.number };
      const audits: AuditEntry[] = [];
      if (isNew && next.historic) audits.push({ ...base, action: 'jornada histórica', category: 'sesion', reason: `Se registra la sesión ${next.number} del ${fmtDay(next.date)} después de realizarse.` });
      if (wasPublished) {
        for (const c of diffSession(original, next, nameOf)) {
          if (!canAll && c.category !== 'formacion') continue;
          audits.push({ ...base, action: 'corrección', category: c.category, playerUid: c.playerUid, playerName: c.playerName, field: c.field, before: c.before, after: c.after, reason: reason.trim() });
        }
        if (canAll && status !== 'publicada') audits.push({ ...base, action: 'despublicación', category: 'sesion', reason: reason.trim() });
      }
      for (const p of late) audits.push({ ...base, action: 'registro histórico (inscripción tardía)', category: 'sesion', playerUid: p.uid, playerName: p.name, field: 'participación anterior a su inscripción', before: `inscrito el ${fmtDay(p.enrolledDate)}`, after: `registro en la sesión del ${fmtDay(next.date)}`, reason: evidence.trim() });
      if (status === 'publicada' && !wasPublished) audits.push({ ...base, action: 'publicación', category: 'sesion', reason: 'Se confirman asistencias, notas y resultados del torneo.' });
      await saveSession(next, audits, canAll ? undefined : ['grades', 'rubric', 'workshop', 'updatedAt', 'updatedBy']);
      // El administrador valida al guardar: la clasificación se actualiza al momento. Las correcciones del docente esperan su validación.
      if (canAll && (wasPublished || status === 'publicada')) await republish({ sessions: [...bundle.sessions.filter((s) => s.id !== next.id), next] });
      setReason('');
      setEvidence('');
      const done = status === 'publicada' && !wasPublished ? '✅ Sesión publicada y clasificación actualizada.' : wasPublished && !canAll ? '✅ Corrección guardada. El administrador debe validarla para que cambie la clasificación.' : '✅ Guardado.';
      // La pantalla puede reutilizarse o recargarse al cambiar de ruta: se actualiza el estado y además viaja el mensaje
      setDraft(next);
      setMsg(done);
      if (isNew) nav(`/liga/sesion/${next.id}`, { replace: true, state: { msg: done } });
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (wasPublished && !reason.trim()) return setMsg('⚠️ Escribe el motivo: borrar una sesión publicada queda en el historial.');
    if (!confirm(`¿Borrar la sesión ${draft.number}? Se pierden su asistencia, notas y resultados.`)) return;
    setBusy(true);
    try {
      const audit: AuditEntry = { at: Date.now(), by: user!.uid, byName: user!.name, action: 'sesión borrada', category: 'sesion', sessionNumber: draft.number, reason: reason.trim() || 'Sesión borrada antes de publicarse.' };
      await deleteSessionDoc(draft.id, audit);
      if (wasPublished) await republish({ sessions: bundle.sessions.filter((s) => s.id !== draft.id) });
      nav('/liga/admin?t=sesiones');
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <Link to="/liga/admin?t=sesiones" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← Sesiones
      </Link>
      <section className="card stack-sm">
        <div className="row-between">
          <h2>{isNew ? 'Nueva sesión' : `Sesión ${draft.number}`}</h2>
          <span className={`pill session-${draft.status}`}>{SESSION_STATUS_ES[draft.status]}</span>
        </div>
        {(isNew ? draft.date < todayIso() : draft.historic) && <span className="pill" style={{ alignSelf: 'flex-start' }}>Jornada anterior (histórica)</span>}
        {isNew && <p className="muted small">Para registrar una jornada que ya se realizó, pon su fecha real. Se calcula igual que una jornada registrada en el momento y no se agrega al calendario.</p>}
        <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.8rem' }}>
          <label className="field" style={{ maxWidth: '8rem' }}>
            <span className="small">Número</span>
            <select value={draft.number} disabled={!canAll} onChange={(e) => patch({ number: Number(e.target.value) })} aria-label="Número de sesión">
              {Array.from({ length: RULES.sessions }, (_, i) => i + 1).map((n) => {
                const taken = bundle.sessions.find((s) => s.number === n && s.id !== draft.id);
                return (
                  <option key={n} value={n} disabled={!!taken}>
                    {n}
                    {taken ? ' (ya existe)' : ''}
                  </option>
                );
              })}
            </select>
          </label>
          <label className="field">
            <span className="small">Fecha real</span>
            <input type="date" value={draft.date} disabled={!canAll} onChange={(e) => patch({ date: e.target.value, ...(isNew ? { historic: e.target.value < todayIso() } : {}) })} aria-label="Fecha de la sesión" />
          </label>
        </div>
        {dup && (
          <p className="small warnbox">
            Ya existe la <Link to={`/liga/sesion/${dup.id}`}>sesión {dup.number} del {fmtDay(dup.date)}</Link>. Ábrela para completarla; no se crea otra.
          </p>
        )}
        <input value={draft.title ?? ''} placeholder="Tema de la sesión (opcional)" disabled={!canAll} onChange={(e) => patch({ title: e.target.value })} aria-label="Tema de la sesión" />
      </section>

      <section className="card stack-sm">
        <div className="row-between">
          <h3>Asistencia</h3>
          <span className="muted small">
            {present.length} de {roster.length} presentes
          </span>
        </div>
        {roster.length === 0 ? (
          <p className="muted small">No hay jugadores inscritos. Inscríbelos en Administrar → Jugadores.</p>
        ) : (
          <>
            {canAll && (
              <button type="button" className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => patch({ attendance: Object.fromEntries(roster.map((p) => [p.uid, true])) })}>
                Marcar a todos presentes
              </button>
            )}
            <div className="raffle-pool">
              {roster.map((p) => (
                <label key={p.uid} className="check small">
                  <input type="checkbox" checked={draft.attendance[p.uid] === true} disabled={!canAll} onChange={(e) => setAttendance(p.uid, e.target.checked)} />
                  {p.name}
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="card stack-sm">
        <h3>Taller y calificaciones (0 a 5)</h3>
        <input value={draft.workshop?.title ?? ''} placeholder="Taller o actividad formativa de la sesión" disabled={!taller} onChange={(e) => patch({ workshop: { ...(draft.workshop ?? { title: '' }), title: e.target.value } })} aria-label="Título del taller" />
        <textarea rows={2} value={draft.workshop?.description ?? ''} placeholder="Qué se trabajó: preguntas, ejercicios, análisis de combates…" disabled={!taller} onChange={(e) => patch({ workshop: { ...(draft.workshop ?? { title: '' }), description: e.target.value } })} aria-label="Descripción del taller" />
        <label className="field">
          <span className="small">Examen de la app vinculado (opcional, sugiere la nota)</span>
          <select value={examId} disabled={!taller} onChange={(e) => patch({ workshop: { ...(draft.workshop ?? { title: '' }), examId: e.target.value || undefined } })} aria-label="Examen vinculado">
            <option value="">— ninguno —</option>
            {(exams ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        </label>
        <p className="muted small">
          La nota refleja el desempeño real en el taller, no solo la asistencia ni los resultados del torneo. Se permiten medios puntos. Sin asistencia no hay nota. No hay recuperaciones ni reemplazos.
        </p>
        {present.length === 0 ? (
          <p className="muted small">Marca primero la asistencia: solo se califica a quienes asistieron.</p>
        ) : (
          present.map((p) => {
            const sug = suggested(p.uid);
            const g = draft.grades[p.uid];
            return (
              <div key={p.uid} className="gradeblock">
                <div className="row-between">
                  <strong className="small">{p.name}</strong>
                  <span className="row-between" style={{ gap: '.4rem' }}>
                    {sug !== undefined && g !== sug && taller && (
                      <button type="button" className="btn ghost small" onClick={() => setGrade(p.uid, String(sug))} title="Nota sugerida según el examen vinculado">
                        Usar {fmt(sug)}
                      </button>
                    )}
                    <select value={g === undefined ? '' : String(g)} disabled={!taller} onChange={(e) => setGrade(p.uid, e.target.value)} aria-label={`Nota de ${p.name}`}>
                      <option value="">sin nota</option>
                      {GRADE_OPTIONS.map((n) => (
                        <option key={n} value={n}>
                          {fmt(n)}
                        </option>
                      ))}
                    </select>
                    {taller && (
                      <button type="button" className="btn ghost small" onClick={() => setOpenRubric(openRubric === p.uid ? undefined : p.uid)} aria-label={`Desglose de ${p.name}`}>
                        Desglose
                      </button>
                    )}
                  </span>
                </div>
                {openRubric === p.uid && (
                  <div className="stack-sm rubric">
                    <span className="muted small">Cada aspecto vale hasta 1 punto; la nota es la suma.</span>
                    {ASPECTS.map((a, i) => (
                      <label key={a} className="row-between small">
                        {a}
                        <select value={String(draft.rubric?.[p.uid]?.[i] ?? 0)} onChange={(e) => setRubric(p.uid, i, Number(e.target.value))} aria-label={`${a} de ${p.name}`}>
                          {[0, 0.5, 1].map((n) => (
                            <option key={n} value={n}>
                              {fmt(n)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      <section className="card stack-sm">
        <h3>Torneo semanal</h3>
        <label className="field" style={{ maxWidth: '14rem' }}>
          <span className="small">Estado</span>
          <select
            value={draft.weekly?.status ?? 'pendiente'}
            disabled={!canAll}
            onChange={(e) => patch({ weekly: { status: e.target.value as EventStatus, entries: e.target.value === 'jugado' ? (draft.weekly?.entries ?? []) : [] } })}
            aria-label="Estado del torneo semanal"
          >
            <option value="pendiente">Pendiente</option>
            <option value="jugado">Jugado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </label>
        {draft.weekly?.status === 'jugado' && (
          <>
            <p className="muted small">Pon la posición real de cada participante en el torneo (1.º, 2.º…). Los externos ocupan su lugar pero no reciben puntos. 1.º = 3, 2.º = 2, 3.º = 1 y del 4.º en adelante 0.</p>
            <EntryEditor entries={draft.weekly.entries} roster={bundle.roster} disabled={!canAll} allowMp pointsOf={matchPointsOf} onChange={(entries) => patch({ weekly: { status: 'jugado', entries } })} />
          </>
        )}
        {draft.weekly?.status === 'cancelado' && <p className="muted small">Un torneo cancelado no suma ni resta: simplemente ese día no hay torneo.</p>}
      </section>

      <section className="card stack-sm">
        <h3>Publicación</h3>
        {canAll && draft.status !== 'publicada' && issues.errors.length > 0 && (
          <ul className="changes small error">
            {issues.errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {issues.warnings.length > 0 && (
          <ul className="changes small warn-text">
            {issues.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {late.length > 0 && (
          <div className="stack-sm warnbox">
            <span className="small">
              {late.map((p) => `${p.name} (inscrito el ${fmtDay(p.enrolledDate)})`).join(', ')}: se inscribió después de esta sesión. Para registrarle asistencia, nota o resultado de una actividad anterior a su inscripción hace falta evidencia de que sí participó.
            </span>
            <input value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="Evidencia (ej. lista de asistencia en papel del 9 dic)" aria-label="Evidencia de participación" />
          </div>
        )}
        {wasPublished && (
          <label className="field">
            <span className="small">Motivo de la corrección (obligatorio, queda en el historial)</span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ej. Se registró mal la asistencia de Ana" aria-label="Motivo de la corrección" />
          </label>
        )}
        {msg && <p className={msg.startsWith('✅') ? 'small' : 'error small'}>{msg}</p>}
        {!canAll && <p className="muted small">Como docente puedes guardar el taller y las notas. {wasPublished ? 'Tus correcciones quedan registradas y el administrador las valida.' : 'Cuando termines, avisa al administrador para que valide y publique.'}</p>}
        <div className="row-between">
          {canAll && !wasPublished && (
            <>
              <button className="btn ghost" disabled={busy} onClick={() => save(draft.status === 'pendiente' ? 'pendiente' : 'borrador')}>
                Guardar
              </button>
              {draft.status !== 'pendiente' && (
                <button className="btn ghost" disabled={busy} onClick={() => save('pendiente')}>
                  Enviar a validación
                </button>
              )}
              <button className="btn" disabled={busy} onClick={() => save('publicada')}>
                Publicar
              </button>
            </>
          )}
          {canAll && wasPublished && (
            <>
              <button className="btn" disabled={busy} onClick={() => save('publicada')}>
                Guardar corrección
              </button>
              <button className="btn ghost" disabled={busy} onClick={() => save('borrador')}>
                Despublicar
              </button>
            </>
          )}
          {!canAll && (
            <button className="btn" disabled={busy} onClick={() => save(original?.status ?? 'borrador')}>
              {wasPublished ? 'Guardar corrección de notas' : 'Guardar taller y notas'}
            </button>
          )}
          {isAdmin && !isNew && (
            <button className="btn danger small" disabled={busy} onClick={remove}>
              Borrar
            </button>
          )}
        </div>
        {isTeacher && !isAdmin && <span className="muted small">Rol: docente.</span>}
      </section>
    </div>
  );
}

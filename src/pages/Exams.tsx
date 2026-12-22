import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { firebaseEnabled } from '../lib/firebase';
import { EXAM_STATUS_ES, useExams, useMyAttempt, useMyGrade, usePeriods, type Exam, type Period } from '../lib/exams';
import Standings from '../components/Standings';
import { Loading } from '../components/ui';

export default function Exams() {
  const { isStaff } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('t') === 'puntos' ? 'puntos' : 'examenes';
  if (!firebaseEnabled) return <p className="muted">Los exámenes necesitan Firebase (no funcionan en modo local).</p>;

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Exámenes</h2>
        {isStaff && tab === 'examenes' && (
          <Link to="/examenes/nuevo" className="btn">
            + Nuevo examen
          </Link>
        )}
      </div>
      <div className="tabs">
        <button className={tab === 'examenes' ? 'active' : ''} onClick={() => setParams({})}>
          Exámenes
        </button>
        <button className={tab === 'puntos' ? 'active' : ''} onClick={() => setParams({ t: 'puntos' })}>
          Puntos
        </button>
      </div>
      {tab === 'puntos' ? <Standings /> : <ExamList />}
    </div>
  );
}

function ExamList() {
  const { user, isStaff } = useAuth();
  const { data: exams, error } = useExams();
  const { data: periods } = usePeriods();
  if (!exams || !periods) return <Loading error={error} />;
  const periodName = new Map(periods.map((p) => [p.id, p.name]));

  if (isStaff) {
    if (exams.length === 0) return <p className="muted">Todavía no hay exámenes. Crea el primero con "+ Nuevo examen".</p>;
    // Agrupados por periodo, el más reciente primero
    return (
      <div className="stack">
        {periods
          .filter((p) => exams.some((e) => e.periodId === p.id))
          .map((p) => (
            <section key={p.id} className="stack-sm">
              <h4>
                {p.name} {p.status === 'cerrado' && <span className="pill">Cerrado</span>}
              </h4>
              {exams
                .filter((e) => e.periodId === p.id)
                .map((e) => (
                  <ExamRow key={e.id} exam={e} periodName={p.name} uid={user?.uid} admin />
                ))}
            </section>
          ))}
      </div>
    );
  }

  const open = exams.filter((e) => e.status === 'abierto');
  const closed = exams.filter((e) => e.status === 'cerrado');
  return (
    <div className="stack">
      {exams.length === 0 && <p className="muted">Cuando el coach publique un examen, aparecerá aquí.</p>}
      {open.length > 0 && (
        <section className="stack-sm">
          <h4>Para presentar</h4>
          {open.map((e) => (
            <ExamRow key={e.id} exam={e} periodName={periodName.get(e.periodId)} uid={user?.uid} />
          ))}
        </section>
      )}
      {closed.length > 0 && (
        <section className="stack-sm">
          <h4>Cerrados</h4>
          {closed.map((e) => (
            <ExamRow key={e.id} exam={e} periodName={periodName.get(e.periodId)} uid={user?.uid} />
          ))}
        </section>
      )}
    </div>
  );
}

function ExamRow({ exam, periodName, uid, admin }: { exam: Exam; periodName?: string; uid?: string; admin?: boolean }) {
  return (
    <Link to={`/examenes/${exam.id}`} className="card teamcard">
      <div className="row-between">
        <strong>{exam.title}</strong>
        <span className={`pill exam-${exam.status}`}>{EXAM_STATUS_ES[exam.status]}</span>
      </div>
      <span className="muted small">
        {periodName ?? 'Sin periodo'} · {exam.questions.length} {exam.questions.length === 1 ? 'pregunta' : 'preguntas'} · {exam.maxPoints} pts
      </span>
      {!admin && <MyStatus exam={exam} uid={uid} />}
    </Link>
  );
}

/** Estado del alumno en un examen: pendiente, enviado o su nota. */
function MyStatus({ exam, uid }: { exam: Exam; uid?: string }) {
  const { data: attempt } = useMyAttempt(exam.id, uid);
  const { data: grade, denied } = useMyGrade(exam.id, exam.status === 'cerrado' ? uid : undefined);
  if (attempt === undefined) return null;
  if (exam.status === 'abierto') return attempt ? <span className="small pos">✅ Enviado</span> : <span className="small warn-text">Pendiente: aún no lo presentas</span>;
  if (!attempt) return <span className="small neg">No presentado (0 puntos)</span>;
  if (denied || !grade || !grade.graded) return <span className="small muted">En calificación…</span>;
  return (
    <span className="small">
      Tu nota: <strong>{grade.total}</strong> / {exam.maxPoints}
    </span>
  );
}

export type { Period };

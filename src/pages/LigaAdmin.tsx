import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { RULES, SESSION_STATUS_ES } from '../lib/season';
import { ensureSeason, logAudit, pendingChanges } from '../lib/seasonData';
import { fmtDay, useSeasonBundle } from '../lib/seasonBundle';
import { Loading } from '../components/ui';
import CheckpointsTab from '../components/liga/CheckpointsTab';
import EnrollmentsTab from '../components/liga/EnrollmentsTab';
import AdjustmentsTab from '../components/liga/AdjustmentsTab';
import AuditTab from '../components/liga/AuditTab';

const ADMIN_TABS = [
  ['resumen', 'Resumen'],
  ['inscripciones', 'Inscripciones'],
  ['sesiones', 'Sesiones'],
  ['checkpoints', 'Checkpoints'],
  ['ajustes', 'Ajustes'],
  ['historial', 'Historial'],
] as const;
const TEACHER_TABS = [
  ['sesiones', 'Sesiones'],
  ['historial', 'Historial'],
] as const;

/** Administración de la temporada. El administrador ve todo; el docente solo las sesiones (taller y notas) y el historial. */
export default function LigaAdmin() {
  const { user, isAdmin, isStaff } = useAuth();
  const b = useSeasonBundle();
  const [params, setParams] = useSearchParams();
  const tabs = isAdmin ? ADMIN_TABS : TEACHER_TABS;
  const tab = tabs.find(([id]) => id === params.get('t'))?.[0] ?? tabs[0][0];

  useEffect(() => {
    if (isAdmin && user && b.season === undefined) ensureSeason(user.uid).catch(() => {});
  }, [isAdmin, user, b.season]);

  if (!isStaff) return <p className="muted">Esta sección es solo para el equipo (administrador o docente).</p>;
  if (b.error) return <p className="muted">No tienes acceso a esta sección.</p>;
  if (!b.loaded || !b.bundle) return <Loading />;
  if (b.season === undefined) return <Loading />;
  const pending = pendingChanges(b.standings, b.bundle);

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Administrar temporada</h2>
        <Link to="/liga" className="btn ghost small">
          ← Liga
        </Link>
      </div>
      <div className="tabs scrolltabs">
        {tabs.map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setParams({ t: id })}>
            {label}
          </button>
        ))}
      </div>
      {isAdmin && pending.length > 0 && tab !== 'resumen' && (
        <p className="card small warnbox">
          Hay cambios sin validar en la clasificación ({pending.length}). <button className="btn small" onClick={() => setParams({ t: 'resumen' })}>Revisar</button>
        </p>
      )}
      {tab === 'resumen' && <Summary b={b} pending={pending} />}
      {tab === 'inscripciones' && <EnrollmentsTab b={b} />}
      {tab === 'sesiones' && <Sessions b={b} />}
      {tab === 'checkpoints' && <CheckpointsTab b={b} />}
      {tab === 'ajustes' && <AdjustmentsTab b={b} />}
      {tab === 'historial' && <AuditTab b={b} />}
    </div>
  );
}

type B = ReturnType<typeof useSeasonBundle>;

function Summary({ b, pending }: { b: B; pending: string[] }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const { sessions, roster, checkpoints, adjustments } = b.bundle!;
  const count = (s: string) => sessions.filter((x) => x.status === s).length;
  const first = sessions.find((s) => s.number === 1);

  const validate = async () => {
    setBusy(true);
    setMsg('');
    try {
      await b.republish();
      await logAudit({ at: Date.now(), by: user!.uid, byName: user!.name, action: 'validación', category: 'temporada', reason: pending.length ? `Se validaron y publicaron: ${pending.join('; ')}.` : 'Se recalculó la clasificación.' });
      setMsg('✅ Clasificación actualizada.');
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card stack-sm">
        <h3>Estado</h3>
        <ul className="changes small">
          <li>
            Jugadores inscritos: <strong>{roster.filter((p) => p.active).length}</strong> · solicitudes pendientes: <strong>{roster.filter((p) => p.status === 'pendiente').length}</strong>
          </li>
          <li>
            Sesiones: <strong>{count('publicada')}</strong> publicadas de {RULES.sessions} · {count('pendiente')} pendientes de validación · {count('borrador')} en borrador
          </li>
          <li>
            Checkpoints publicados: <strong>{checkpoints.filter((c) => c.published).length}</strong> de {checkpoints.length}
          </li>
          <li>
            Ajustes manuales: <strong>{adjustments.length}</strong>
          </li>
        </ul>
      </section>

      <section className={`card stack-sm ${pending.length ? 'nextstep' : ''}`}>
        <h3>Clasificación</h3>
        {pending.length === 0 ? (
          <p className="small">✅ La clasificación publicada está al día.{b.standings ? ` Última actualización: ${new Date(b.standings.computedAt).toLocaleString('es')}.` : ''}</p>
        ) : (
          <>
            <p className="small">Hay cambios guardados que todavía no están en la clasificación que ven los jugadores:</p>
            <ul className="changes small">
              {pending.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </>
        )}
        {msg && <p className={msg.startsWith('✅') ? 'small' : 'error small'}>{msg}</p>}
        <button className={`btn ${pending.length ? '' : 'ghost'}`} style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={validate}>
          {pending.length ? 'Validar y actualizar la clasificación' : 'Recalcular clasificación'}
        </button>
      </section>

      <section className="card stack-sm">
        <h3>Para empezar a cargar los datos reales</h3>
        <ol className="small" style={{ margin: 0, paddingLeft: '1.2rem', display: 'flex', flexDirection: 'column', gap: '.3rem' }}>
          <li>
            En <strong>Inscripciones</strong>, aprueba las solicitudes de quienes quieren participar (o inscribe directamente a quien no la haya enviado).
          </li>
          <li>
            Registra la primera jornada (9 de diciembre de 2026):{' '}
            {first ? (
              <Link to={`/liga/sesion/${first.id}`}>abrir la sesión 1 para completarla</Link>
            ) : (
              <Link to="/liga/sesion/nueva?n=1&fecha=2026-12-09">crear la sesión 1 con su fecha original</Link>
            )}
            .
          </li>
          <li>Marca la asistencia, anota el taller y las notas, carga las posiciones del torneo y publica.</li>
          <li>Repite con las demás jornadas. Las fechas de los Checkpoints se editan en su pestaña.</li>
        </ol>
      </section>
    </div>
  );
}

function Sessions({ b }: { b: B }) {
  const { isAdmin } = useAuth();
  const { sessions } = b.bundle!;
  const full = sessions.length >= RULES.sessions;
  const first = sessions.find((s) => s.number === 1);
  return (
    <div className="stack">
      {isAdmin && (
        <section className="card stack-sm">
          <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.5rem' }}>
            {full ? (
              <span className="muted small">Ya están las {RULES.sessions} sesiones de la temporada.</span>
            ) : (
              <>
                <Link to="/liga/sesion/nueva" className="btn small">
                  + Nueva sesión
                </Link>
                <Link to="/liga/sesion/nueva?historica=1" className="btn ghost small">
                  Registrar jornada anterior
                </Link>
              </>
            )}
            {!first && (
              <Link to="/liga/sesion/nueva?n=1&fecha=2026-12-09" className="btn ghost small">
                Registrar la primera jornada (9 dic 2026)
              </Link>
            )}
          </div>
          <p className="muted small">Una jornada anterior se registra con su fecha real, sin crear sesiones ficticias ni mover el calendario, y se calcula igual que una registrada en el momento.</p>
        </section>
      )}
      {sessions.length === 0 && <p className="muted">Todavía no hay sesiones.</p>}
      {sessions.map((s) => {
        const present = Object.values(s.attendance).filter(Boolean).length;
        const graded = Object.keys(s.grades).length;
        return (
          <Link key={s.id} to={`/liga/sesion/${s.id}`} className="card teamcard">
            <div className="row-between">
              <strong>
                Sesión {s.number} · {fmtDay(s.date)}
              </strong>
              <span className={`pill session-${s.status}`}>{SESSION_STATUS_ES[s.status]}</span>
            </div>
            <span className="muted small">
              {s.title || s.workshop?.title || 'Sin tema'} · {present} asistentes · {graded} notas · torneo: {s.weekly?.status ?? 'pendiente'}
              {s.historic ? ' · jornada anterior' : ''}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

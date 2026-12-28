import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { firebaseEnabled } from '../lib/firebase';
import { OWNER_UID, setCoach, setTeacher, useCoaches, useProfiles, useTeachers, type Profile } from '../lib/roles';
import { useAllTeams } from '../lib/teams';
import { Loading } from '../components/ui';
import { ACCESS_ES, approveExisting, decideAccess, useAccessRequests } from '../lib/access';
import CopyCode from '../components/CopyCode';

export default function CoachPanel() {
  const { isAdmin, isOwner, user: me } = useAuth();
  const { data: requests } = useAccessRequests(isAdmin);
  const { items: profiles, error } = useProfiles();
  const { items: coaches } = useCoaches();
  const { items: teachers } = useTeachers();
  const { teams } = useAllTeams();
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState('');

  if (!firebaseEnabled) return <p className="muted">El panel del coach necesita Firebase (no funciona en modo local).</p>;
  if (!isAdmin) return <p className="muted">Esta sección es solo para coaches.</p>;
  if (!profiles) return <Loading error={error} />;

  const coachIds = new Set((coaches ?? []).map((c) => c.uid));
  const teacherIds = new Set((teachers ?? []).map((c) => c.uid));
  const teamCount = (uid: string) => (teams ?? []).filter((t) => t.ownerId === uid).length;
  const role = (uid: string) => (uid === OWNER_UID ? 0 : coachIds.has(uid) ? 1 : 2);
  const shown = (p: Profile) => p.nickname || p.name;
  const list = [...profiles].sort((a, b) => role(a.uid) - role(b.uid) || shown(a).localeCompare(shown(b)));

  const toggle = async (p: Profile) => {
    const on = !coachIds.has(p.uid);
    if (!confirm(on ? `¿Hacer coach a ${shown(p)}? Podrá editar, comentar y borrar equipos de todos.` : `¿Quitarle el rol de coach a ${shown(p)}?`)) return;
    setBusy(p.uid);
    setMsg('');
    try {
      await setCoach(p.uid, shown(p), on);
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(undefined);
    }
  };

  const toggleTeacher = async (p: Profile) => {
    const on = !teacherIds.has(p.uid);
    if (!confirm(on ? `¿Hacer docente a ${shown(p)}? Podrá crear talleres y exámenes y calificar, pero no cambiar la asistencia ni publicar.` : `¿Quitarle el rol de docente a ${shown(p)}?`)) return;
    setBusy(p.uid);
    setMsg('');
    try {
      await setTeacher(p.uid, shown(p), on);
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="stack">
      <h2>Panel del coach</h2>
      <p className="muted small">
        {isOwner
          ? 'Eres el coach principal: solo tú puedes nombrar o quitar coaches, y nadie puede quitarte el rol.'
          : 'Solo el coach principal puede nombrar o quitar coaches.'}{' '}
        Los usuarios aparecen aquí después de iniciar sesión por primera vez.
      </p>
      {msg && <p className="error small">{msg}</p>}
      <section className="card stack-sm" data-testid="access-requests">
        <strong>Solicitudes de acceso</strong>
        {requests?.filter((r) => r.status === 'pendiente').map((r) => (
          <div key={r.uid} className="row-between" data-testid="access-request">
            <span>{r.name}<br /><span className="muted small">{r.email} · {new Date(r.requestedAt).toLocaleDateString('es')}</span></span>
            <span className="row-between" style={{ gap: '.4rem' }}>
              <button className="btn small" onClick={() => me && decideAccess(r, 'aprobado', me)}>Aprobar</button>
              <button className="btn ghost small" onClick={() => me && decideAccess(r, 'rechazado', me)}>Rechazar</button>
            </span>
          </div>
        ))}
        {!requests?.some((r) => r.status === 'pendiente') && <span className="muted small">No hay solicitudes pendientes.</span>}
        <details className="small">
          <summary>Cuentas ya registradas</summary>
          <p className="muted">Las cuentas que ya existían antes del pre-registro no tienen solicitud. Este botón las aprueba a todas de una vez.</p>
          <button className="btn ghost small" onClick={async () => me && confirm('¿Aprobar a todos los usuarios que ya están registrados?') && setMsg(`Aprobados: ${await approveExisting(me)}.`)}>Aprobar a los usuarios actuales</button>
          <ul>{requests?.filter((r) => r.status !== 'pendiente').map((r) => <li key={r.uid}>{r.name}: {ACCESS_ES[r.status]} {r.status === 'rechazado' && <button className="btn ghost small" onClick={() => me && decideAccess(r, 'aprobado', me)}>Aprobar</button>}{r.status === 'aprobado' && <button className="btn ghost small" onClick={() => me && decideAccess(r, 'rechazado', me)}>Bloquear</button>}</li>)}</ul>
        </details>
      </section>
      <div className="stack-sm">
        {list.map((p) => {
          const n = teamCount(p.uid);
          return (
            <div key={p.uid} className="card userrow">
              {p.photo ? <img className="avatar" src={p.photo} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{shown(p)[0]?.toUpperCase()}</span>}
              <div className="userrow-main">
                <strong>{shown(p)}</strong>{' '}
                {p.uid === OWNER_UID ? <span className="pill coach-pill">Coach principal</span> : coachIds.has(p.uid) ? <span className="pill coach-pill">Coach</span> : <span className="pill">Jugador</span>}
                {teacherIds.has(p.uid) && <span className="pill status-en_curso"> Docente</span>}
                <div className="muted small">
                  {p.nickname && p.name !== p.nickname ? `${p.name} · ` : ''}
                  {p.email}
                </div>
                <CopyCode code={p.trainerCode} />
                <div className="muted small">
                  {n} {n === 1 ? 'equipo' : 'equipos'}
                  {p.lastLogin ? ` · última vez ${new Date(p.lastLogin).toLocaleDateString('es')}` : ''}
                </div>
              </div>
              {isOwner && p.uid !== OWNER_UID && (
                <span className="stack-sm" style={{ alignItems: 'stretch' }}>
                  <button className={`btn small ${coachIds.has(p.uid) ? 'ghost' : ''}`} disabled={busy === p.uid} onClick={() => toggle(p)}>
                    {coachIds.has(p.uid) ? 'Quitar coach' : 'Hacer coach'}
                  </button>
                  <button className={`btn small ${teacherIds.has(p.uid) ? 'ghost' : ''}`} disabled={busy === p.uid} onClick={() => toggleTeacher(p)}>
                    {teacherIds.has(p.uid) ? 'Quitar docente' : 'Hacer docente'}
                  </button>
                </span>
              )}
              {p.uid === OWNER_UID && <span title="Este rol no se puede quitar">🔒</span>}
            </div>
          );
        })}
      </div>
      <Link to="/equipos" className="small">
        Ver los equipos del grupo →
      </Link>
    </div>
  );
}

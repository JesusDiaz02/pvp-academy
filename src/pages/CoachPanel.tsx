import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { firebaseEnabled } from '../lib/firebase';
import { OWNER_UID, setCoach, useCoaches, useProfiles, type Profile } from '../lib/roles';
import { useAllTeams } from '../lib/teams';
import { Loading } from '../components/ui';
import CopyCode from '../components/CopyCode';

export default function CoachPanel() {
  const { isAdmin, isOwner } = useAuth();
  const { items: profiles, error } = useProfiles();
  const { items: coaches } = useCoaches();
  const { teams } = useAllTeams();
  const [busy, setBusy] = useState<string>();
  const [msg, setMsg] = useState('');

  if (!firebaseEnabled) return <p className="muted">El panel del coach necesita Firebase (no funciona en modo local).</p>;
  if (!isAdmin) return <p className="muted">Esta sección es solo para coaches.</p>;
  if (!profiles) return <Loading error={error} />;

  const coachIds = new Set((coaches ?? []).map((c) => c.uid));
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
      <div className="stack-sm">
        {list.map((p) => {
          const n = teamCount(p.uid);
          return (
            <div key={p.uid} className="card userrow">
              {p.photo ? <img className="avatar" src={p.photo} alt="" referrerPolicy="no-referrer" /> : <span className="avatar">{shown(p)[0]?.toUpperCase()}</span>}
              <div className="userrow-main">
                <strong>{shown(p)}</strong>{' '}
                {p.uid === OWNER_UID ? <span className="pill coach-pill">Coach principal</span> : coachIds.has(p.uid) ? <span className="pill coach-pill">Coach</span> : <span className="pill">Alumno</span>}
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
                <button className={`btn small ${coachIds.has(p.uid) ? 'ghost' : ''}`} disabled={busy === p.uid} onClick={() => toggle(p)}>
                  {coachIds.has(p.uid) ? 'Quitar coach' : 'Hacer coach'}
                </button>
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

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { leagueInfo, useDb } from '../lib/data';
import { useAuth } from '../lib/auth';
import { useAllTeams } from '../lib/teams';
import { Loading, Sprite } from '../components/ui';

export default function Teams() {
  const { data: db, error } = useDb();
  const { user, isAdmin } = useAuth();
  const { teams, error: tErr } = useAllTeams();
  const [onlyMine, setOnlyMine] = useState(true);
  const [owner, setOwner] = useState('');

  if (!db) return <Loading error={error} />;
  // Entrenadores con al menos un equipo, para filtrar en "Del grupo"
  const owners = [...new Map((teams ?? []).map((t) => [t.ownerId, t.ownerName])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const list = (teams ?? []).filter((t) => (onlyMine ? t.ownerId === user?.uid : !owner || t.ownerId === owner));

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Equipos</h2>
        <Link to="/equipos/nuevo" className="btn">
          + Nuevo equipo
        </Link>
      </div>
      {isAdmin ? (
        <div className="tabs">
          <button className={onlyMine ? 'active' : ''} onClick={() => setOnlyMine(true)}>
            Mis equipos
          </button>
          <button className={!onlyMine ? 'active' : ''} onClick={() => setOnlyMine(false)}>
            Del grupo
          </button>
        </div>
      ) : (
        <p className="muted small">
          Tus equipos son privados (solo tú y los coaches los ven). Los equipos de los demás se ven en los <Link to="/torneos">torneos</Link> cuando empiezan.
        </p>
      )}
      {!onlyMine && owners.length > 1 && (
        <select value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Todos los entrenadores ({teams?.length ?? 0} equipos)</option>
          {owners.map(([id, name]) => (
            <option key={id} value={id}>
              {name} ({teams!.filter((t) => t.ownerId === id).length})
            </option>
          ))}
        </select>
      )}
      {!teams ? (
        <Loading error={tErr} />
      ) : list.length === 0 ? (
        <p className="muted">Todavía no hay equipos aquí. ¡Crea el primero!</p>
      ) : (
        list.map((t) => (
          <Link key={t.id} to={`/equipos/${t.id}`} className="card teamcard">
            <div className="row-between">
              <strong>
                {t.name} {t.coachNotes && <span title="Tiene comentario del coach">💬</span>}
              </strong>
              <span className={`pill ${leagueInfo(db, t.leagueId).retired ? 'warn' : ''}`}>
                {leagueInfo(db, t.leagueId).title}
                {leagueInfo(db, t.leagueId).retired && ' · terminada'}
              </span>
            </div>
            <div className="teamsprites">
              {t.members.map((m, i) => {
                const p = db.byId.get(m.speciesId);
                return p ? <Sprite key={i} p={p} size={48} /> : null;
              })}
            </div>
            {!onlyMine && <span className="muted small">por {t.ownerName}</span>}
          </Link>
        ))
      )}
    </div>
  );
}

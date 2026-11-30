import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useDb } from '../lib/data';
import { useAuth } from '../lib/auth';
import { useAllTeams } from '../lib/teams';
import { Loading, Sprite } from '../components/ui';

export default function Teams() {
  const { data: db, error } = useDb();
  const { user } = useAuth();
  const { teams, error: tErr } = useAllTeams();
  const [onlyMine, setOnlyMine] = useState(true);

  if (!db) return <Loading error={error} />;
  const list = (teams ?? []).filter((t) => !onlyMine || t.ownerId === user?.uid);

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Equipos</h2>
        <Link to="/equipos/nuevo" className="btn">
          + Nuevo equipo
        </Link>
      </div>
      <div className="tabs">
        <button className={onlyMine ? 'active' : ''} onClick={() => setOnlyMine(true)}>
          Mis equipos
        </button>
        <button className={!onlyMine ? 'active' : ''} onClick={() => setOnlyMine(false)}>
          Del grupo
        </button>
      </div>
      {!teams ? (
        <Loading error={tErr} />
      ) : list.length === 0 ? (
        <p className="muted">Todavía no hay equipos aquí. ¡Crea el primero!</p>
      ) : (
        list.map((t) => (
          <Link key={t.id} to={`/equipos/${t.id}`} className="card teamcard">
            <div className="row-between">
              <strong>{t.name}</strong>
              <span className="pill">{db.leagueById.get(t.leagueId)?.title ?? t.leagueId}</span>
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

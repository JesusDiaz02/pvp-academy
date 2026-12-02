import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { fmtDate, useDb, useRankings } from '../lib/data';
import { LeagueSelect, Loading, MoveName, Sprite, TypeBadge } from '../components/ui';
import MoveLangSelect from '../components/MoveLangSelect';

const ROLE_LABELS = ['Lead', 'Closer', 'Switch', 'Charger', 'Attacker', 'Consistencia'];

export default function Rankings() {
  const { leagueId = 'all-1500' } = useParams();
  const nav = useNavigate();
  const { data: db, error } = useDb();
  const { data: rankings, error: rErr } = useRankings(leagueId);
  const [q, setQ] = useState('');
  const [role, setRole] = useState(-1);
  const [limit, setLimit] = useState(50);

  const rows = useMemo(() => {
    if (!rankings || !db) return [];
    const n = q.trim().toLowerCase();
    let list = rankings.filter((r) => db.byId.has(r.speciesId));
    if (n) list = list.filter((r) => db.byId.get(r.speciesId)!.speciesName.toLowerCase().includes(n));
    if (role >= 0) list = [...list].sort((a, b) => (b.scores?.[role] ?? 0) - (a.scores?.[role] ?? 0));
    return list;
  }, [rankings, db, q, role]);

  if (!db) return <Loading error={error} />;
  const league = db.leagueById.get(leagueId);

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Rankings</h2>
        <Link to="/novedades" className="muted small">
          Datos del {fmtDate(db.meta.syncedAt)} · novedades →
        </Link>
      </div>
      {!league && db.retiredById.has(leagueId) && (
        <p className="card small warnbox">🏁 Esta copa ya terminó; estos son sus últimos rankings publicados.</p>
      )}
      <div className="filters">
        <LeagueSelect db={db} value={leagueId} onChange={(id) => nav(`/rankings/${id}`)} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar por nombre…" />
        <MoveLangSelect compact />
        <select value={role} onChange={(e) => setRole(Number(e.target.value))}>
          <option value={-1}>Ordenar: general</option>
          {ROLE_LABELS.map((r, i) => (
            <option key={r} value={i}>
              Ordenar: {r}
            </option>
          ))}
        </select>
      </div>
      {league?.rules && league.rules.length > 0 && (
        <ul className="card small rules">
          {league.rules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      {!rankings ? (
        <Loading error={rErr} />
      ) : (
        <>
          <ol className="ranklist">
            {rows.slice(0, limit).map((r) => {
              const p = db.byId.get(r.speciesId)!;
              const [fast, c1, c2] = r.moveset;
              return (
                <li key={r.speciesId}>
                  <Link to={`/pokemon/${p.speciesId}?league=${leagueId}`} className="rankrow">
                    <span className="rank">#{r.rank}</span>
                    <Sprite p={p} />
                    <div className="rank-main">
                      <div>
                        <strong>{p.speciesName}</strong> {p.types.map((t) => <TypeBadge key={t} type={t} />)}
                      </div>
                      <div className="small">
                        <MoveName m={db.moveById.get(fast)} elite={p.eliteMoves?.includes(fast)} /> ·{' '}
                        <MoveName m={db.moveById.get(c1)} elite={p.eliteMoves?.includes(c1)} />
                        {c2 && (
                          <>
                            {' · '}
                            <MoveName m={db.moveById.get(c2)} elite={p.eliteMoves?.includes(c2)} />
                          </>
                        )}
                      </div>
                    </div>
                    <span className="score">{role >= 0 ? r.scores?.[role] : r.score}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {rows.length > limit && (
            <button className="btn ghost" onClick={() => setLimit(limit + 100)}>
              Ver más ({rows.length - limit} restantes)
            </button>
          )}
        </>
      )}
    </div>
  );
}

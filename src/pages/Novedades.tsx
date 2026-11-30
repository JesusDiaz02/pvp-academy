import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, useChangelog, useDb, type Db } from '../lib/data';
import type { ChangelogEntry } from '../lib/types';
import { FIELD_ES, fmtVal, markSeen } from '../lib/news';
import { Loading } from '../components/ui';

export default function Novedades() {
  const { data: db, error } = useDb();
  const { data: log } = useChangelog();
  // Al abrir esta página se dan por vistas las novedades
  useEffect(() => {
    if (log?.[0]) markSeen(log[0].date);
  }, [log]);

  if (!db || !log) return <Loading error={error} />;
  return (
    <div className="stack">
      <h2>Novedades del meta</h2>
      <p className="muted small">
        Cada día se revisan los datos de PvPoke. Cuando cambia algo (copas nuevas, cambio de temporada, ajustes de ataques o rankings) se actualiza la
        app y queda registrado aquí. Última revisión con cambios: {fmtDate(db.meta.syncedAt)} · Game Master {db.meta.gamemasterTimestamp}.
      </p>
      {log.length === 0 && <p className="muted">Todavía no hay novedades registradas.</p>}
      {log.map((e) => (
        <Entry key={e.date} e={e} db={db} />
      ))}
    </div>
  );
}

function Entry({ e, db }: { e: ChangelogEntry; db: Db }) {
  const name = (id: string) => db.byId.get(id)?.speciesName ?? id;
  const pos = (n: number | null) => (n === null ? 'fuera' : `#${n}`);
  return (
    <section className="card stack-sm">
      <div className="row-between">
        <h3>{fmtDate(e.date)}</h3>
        {e.gamemasterChanged && <span className="pill">Game Master {e.gamemasterTimestamp.slice(0, 10)}</span>}
      </div>
      {e.firstSync && <p className="small">Primera carga de datos de PvPoke.</p>}
      {e.added.length > 0 && (
        <p className="small">
          <strong>🆕 Copas nuevas: </strong>
          {e.added.map((l, i) => (
            <span key={l.id}>
              {i > 0 && ', '}
              <Link to={`/rankings/${l.id}`}>{l.title}</Link>
            </span>
          ))}
        </p>
      )}
      {e.removed.length > 0 && (
        <p className="small">
          <strong>🏁 Terminaron: </strong>
          {e.removed.map((l) => l.title).join(', ')}
          <span className="muted"> (los equipos guardados para estas copas se conservan)</span>
        </p>
      )}
      {e.moveChanges.length > 0 && (
        <div className="small">
          <strong>⚖️ Ajustes de ataques</strong>
          <ul className="changes">
            {e.moveChanges.map((m) => (
              <li key={m.moveId}>
                <span className="move">{m.name}</span>:{' '}
                {m.diffs.map((d) => `${FIELD_ES[d.field] ?? d.field} ${fmtVal(d.from)} → ${fmtVal(d.to)}`).join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.newMoves.length > 0 && (
        <p className="small">
          <strong>Ataques nuevos: </strong>
          {e.newMoves.join(', ')}
        </p>
      )}
      {e.newPokemon.length > 0 && (
        <p className="small">
          <strong>✨ Pokémon nuevos: </strong>
          {e.newPokemon.map(name).join(', ')}
        </p>
      )}
      {e.rankingChanges.length > 0 && (
        <div className="small">
          <strong>📊 Movimientos en los rankings</strong>
          <ul className="changes">
            {e.rankingChanges.map((r) => (
              <li key={r.leagueId}>
                <Link to={`/rankings/${r.leagueId}`}>{r.title}</Link>:{' '}
                {r.movers.map((m, i) => (
                  <span key={m.speciesId}>
                    {i > 0 && ' · '}
                    {name(m.speciesId)} {pos(m.from)} → {pos(m.to)}{' '}
                    <span className={m.to !== null && (m.from === null || m.to < m.from) ? 'pos' : 'neg'}>
                      {m.to !== null && (m.from === null || m.to < m.from) ? '▲' : '▼'}
                    </span>
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.leaguesUpdated > e.rankingChanges.length && (
        <p className="muted small">Otras {e.leaguesUpdated - e.rankingChanges.length} ligas con cambios menores en los rankings.</p>
      )}
    </section>
  );
}

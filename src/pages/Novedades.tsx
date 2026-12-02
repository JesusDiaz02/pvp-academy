import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, useChangelog, useDb, type Db } from '../lib/data';
import type { ChangelogEntry } from '../lib/types';
import { FIELD_ES, fmtVal, markSeen } from '../lib/news';
import { useMoveLabel } from '../lib/prefs';
import { Loading, Sprite } from '../components/ui';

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
        Cada 6 horas se revisan los datos de PvPoke. Cuando cambia algo (copas nuevas, cambio de temporada, ajustes de ataques o rankings) se actualiza la
        app y queda registrado aquí. Última revisión con cambios: {fmtDate(db.meta.syncedAt)} · Game Master {db.meta.gamemasterTimestamp}.
      </p>
      {log.length === 0 && <p className="muted">Todavía no hay novedades registradas.</p>}
      {log.map((e) => (
        <Entry key={e.date} e={e} db={db} />
      ))}
    </div>
  );
}

type Mover = ChangelogEntry['rankingChanges'][number]['movers'][number];
/** Subió (o entró al ranking). */
const up = (m: Mover) => m.to !== null && (m.from === null || m.to < m.from);
const delta = (m: Mover) => Math.abs((m.from ?? 999) - (m.to ?? 999));
const deltaLabel = (m: Mover) => (m.from === null ? 'Nuevo' : m.to === null ? 'Sale' : `${up(m) ? '+' : '−'}${Math.abs(m.from - m.to)}`);

function Entry({ e, db }: { e: ChangelogEntry; db: Db }) {
  const label = useMoveLabel();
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
                <span className="move">{label(db.moveById.get(m.moveId), m.name)}</span>:{' '}
                {m.diffs.map((d) => `${FIELD_ES[d.field] ?? d.field} ${fmtVal(d.from)} → ${fmtVal(d.to)}`).join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
      {e.newMoves.length > 0 && (
        <p className="small">
          <strong>Ataques nuevos: </strong>
          {e.newMoves.map((n) => label(db.moves.find((m) => m.name === n), n)).join(', ')}
        </p>
      )}
      {e.newPokemon.length > 0 && (
        <p className="small">
          <strong>✨ Pokémon nuevos: </strong>
          {e.newPokemon.map(name).join(', ')}
        </p>
      )}
      {e.rankingChanges.length > 0 && (
        <div className="stack-sm">
          <strong className="small">📊 Movimientos en los rankings</strong>
          {e.rankingChanges.map((r) => (
            <details key={r.leagueId} className="movers" open={e.rankingChanges.length <= 3}>
              <summary>
                <span>{r.title}</span>
                <span className="muted small">
                  {r.movers.filter(up).length > 0 && <span className="pos">▲{r.movers.filter(up).length}</span>}{' '}
                  {r.movers.filter((m) => !up(m)).length > 0 && <span className="neg">▼{r.movers.filter((m) => !up(m)).length}</span>}
                </span>
              </summary>
              <table className="mtable moverstable">
                <tbody>
                  {[...r.movers].sort((a, b) => Number(up(b)) - Number(up(a)) || delta(b) - delta(a)).map((m) => {
                    const p = db.byId.get(m.speciesId);
                    return (
                      <tr key={m.speciesId}>
                        <td className="mv-mon">
                          {p && <Sprite p={p} size={28} />}
                          <Link to={`/pokemon/${m.speciesId}`}>{name(m.speciesId)}</Link>
                        </td>
                        <td className="mv-pos">
                          <span className="muted">{pos(m.from)}</span> → <strong>{pos(m.to)}</strong>
                        </td>
                        <td className="mv-delta">
                          <span className={`pill ${up(m) ? 'up' : 'down'}`}>{deltaLabel(m)}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <Link to={`/rankings/${r.leagueId}`} className="small">
                Ver ranking completo →
              </Link>
            </details>
          ))}
        </div>
      )}
      {e.leaguesUpdated > e.rankingChanges.length && (
        <p className="muted small">Otras {e.leaguesUpdated - e.rankingChanges.length} ligas con cambios menores en los rankings.</p>
      )}
    </section>
  );
}

import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { loadRankings, moveStats, useDb, leagueShort } from '../lib/data';
import { rankAllIVs } from '../lib/pvpmath';
import { effectiveness, TYPES } from '../lib/typechart';
import type { RankingEntry } from '../lib/types';
import { LeagueSelect, Loading, MoveName, Sprite, TypeBadge } from '../components/ui';

export default function PokemonDetail() {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const leagueId = sp.get('league') ?? 'all-1500';
  const { data: db, error } = useDb();
  const [entry, setEntry] = useState<RankingEntry | null | undefined>();
  const [coreRanks, setCoreRanks] = useState<Record<string, RankingEntry | null>>({});

  useEffect(() => {
    setEntry(undefined);
    loadRankings(leagueId)
      .then((r) => setEntry(r.find((x) => x.speciesId === id) ?? null))
      .catch(() => setEntry(null));
  }, [id, leagueId]);

  useEffect(() => {
    if (!db) return;
    const core = db.leagues.filter((l) => l.core);
    Promise.all(core.map((l) => loadRankings(l.id).then((r) => [l.id, r.find((x) => x.speciesId === id) ?? null] as const))).then((pairs) =>
      setCoreRanks(Object.fromEntries(pairs)),
    );
  }, [db, id]);

  if (!db) return <Loading error={error} />;
  const p = db.byId.get(id);
  if (!p) return <p>No encontré ese Pokémon.</p>;

  const league = db.leagueById.get(leagueId)!;
  const elite = new Set(p.eliteMoves ?? []);
  const weak = TYPES.map((t) => ({ t, m: effectiveness(t, p.types) })).filter((x) => x.m > 1).sort((a, b) => b.m - a.m);
  const resist = TYPES.map((t) => ({ t, m: effectiveness(t, p.types) })).filter((x) => x.m < 1).sort((a, b) => a.m - b.m);
  const r1 = league.cp < 10000 ? rankAllIVs(p.baseStats, league.cp, 50)[0] : null;
  const maxBase = 300;

  return (
    <div className="stack">
      <section className="card detail-head">
        <Sprite p={p} size={96} />
        <div>
          <span className="muted">#{p.dex}</span>
          <h2>{p.speciesName}</h2>
          <div>{p.types.map((t) => <TypeBadge key={t} type={t} />)}</div>
        </div>
      </section>

      <section className="card">
        <h3>Stats base</h3>
        {(['atk', 'def', 'hp'] as const).map((k) => (
          <div key={k} className="statbar">
            <span>{{ atk: 'Ataque', def: 'Defensa', hp: 'PS' }[k]}</span>
            <div className="bar">
              <div style={{ width: `${Math.min(100, (p.baseStats[k] / maxBase) * 100)}%` }} />
            </div>
            <strong>{p.baseStats[k]}</strong>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>Posición en las ligas</h3>
        <div className="leaguechips">
          {db.leagues
            .filter((l) => l.core)
            .map((l) => {
              const r = coreRanks[l.id];
              return (
                <button key={l.id} className={`chip ${l.id === leagueId ? 'active' : ''}`} onClick={() => setSp({ league: l.id })}>
                  {leagueShort(l.cp)}: {r ? `#${r.rank}` : '—'}
                </button>
              );
            })}
        </div>
        <div className="filters">
          <LeagueSelect db={db} value={leagueId} onChange={(l) => setSp({ league: l })} />
        </div>
        {entry === undefined ? (
          <Loading />
        ) : entry === null ? (
          <p className="muted">No aparece en los rankings de {league.title}.</p>
        ) : (
          <div className="stack-sm">
            <p>
              <strong>#{entry.rank}</strong> en {league.title} · puntaje <strong>{entry.score}</strong>
            </p>
            <p>
              <span className="muted">Moveset recomendado: </span>
              {entry.moveset.map((m, i) => (
                <span key={m}>
                  {i > 0 && ' · '}
                  <MoveName m={db.moveById.get(m)} elite={elite.has(m)} />
                </span>
              ))}
            </p>
            {entry.matchups && (
              <p className="small">
                <span className="muted">Gana contra: </span>
                {entry.matchups.map((o) => db.byId.get(o)?.speciesName ?? o).join(', ')}
              </p>
            )}
            {entry.counters && (
              <p className="small">
                <span className="muted">Pierde contra: </span>
                {entry.counters.map((o) => db.byId.get(o)?.speciesName ?? o).join(', ')}
              </p>
            )}
          </div>
        )}
        {r1 && (
          <p className="small">
            <span className="muted">IV rank 1 ({leagueShort(league.cp)}, nivel ≤ 50): </span>
            <strong>
              {r1.ivs.atk}/{r1.ivs.def}/{r1.ivs.hp}
            </strong>{' '}
            nivel {r1.level}, {r1.cp} PC · <Link to={`/ivs/${p.speciesId}?cp=${league.cp}`}>abrir calculadora →</Link>
          </p>
        )}
      </section>

      <section className="card">
        <h3>Ataques rápidos</h3>
        <table className="movetable">
          <thead>
            <tr>
              <th>Ataque</th>
              <th title="Daño">Pot</th>
              <th title="Energía generada">Ene</th>
              <th title="Turnos">T</th>
              <th title="Daño por turno">DPT</th>
              <th title="Energía por turno">EPT</th>
              <th title="Usos en el ranking de esta liga">Uso</th>
            </tr>
          </thead>
          <tbody>
            {p.fastMoves.map((id) => {
              const m = db.moveById.get(id);
              if (!m) return null;
              const s = moveStats(m);
              const use = usagePct(entry?.fastUsage, id);
              return (
                <tr key={id}>
                  <td>
                    <MoveName m={m} elite={elite.has(id)} />
                  </td>
                  <td>{m.power}</td>
                  <td>{m.energyGain}</td>
                  <td>{s.kind === 'fast' && s.turns}</td>
                  <td>{s.kind === 'fast' && s.dpt.toFixed(1)}</td>
                  <td>{s.kind === 'fast' && s.ept.toFixed(1)}</td>
                  <td>{use}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        <h3>Ataques cargados</h3>
        <table className="movetable">
          <thead>
            <tr>
              <th>Ataque</th>
              <th>Pot</th>
              <th title="Energía requerida">Ene</th>
              <th title="Daño por energía">DPE</th>
              <th>Efecto</th>
              <th>Uso</th>
            </tr>
          </thead>
          <tbody>
            {p.chargedMoves.map((id) => {
              const m = db.moveById.get(id);
              if (!m) return null;
              const s = moveStats(m);
              return (
                <tr key={id}>
                  <td>
                    <MoveName m={m} elite={elite.has(id)} />
                  </td>
                  <td>{m.power}</td>
                  <td>{m.energy}</td>
                  <td>{s.kind === 'charged' && s.dpe.toFixed(2)}</td>
                  <td className="small">{buffText(m.buffs, m.buffTarget, m.buffApplyChance)}</td>
                  <td>{usagePct(entry?.chargedUsage, id)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted small">★ = movimiento élite/legado. "Uso" = % de simulaciones de PvPoke en esta liga donde se usa.</p>
      </section>

      <section className="card">
        <h3>Debilidades y resistencias</h3>
        <p className="small">
          <span className="muted">Débil a: </span>
          {weak.map((x) => (
            <span key={x.t}>
              <TypeBadge type={x.t} />
              <span className="small">×{x.m.toFixed(2)} </span>
            </span>
          ))}
        </p>
        <p className="small">
          <span className="muted">Resiste: </span>
          {resist.map((x) => (
            <span key={x.t}>
              <TypeBadge type={x.t} />
              <span className="small">×{x.m.toFixed(2)} </span>
            </span>
          ))}
        </p>
      </section>
    </div>
  );
}

function usagePct(usage: { moveId: string; uses: number }[] | undefined, id: string) {
  if (!usage?.length) return '';
  const total = usage.reduce((a, u) => a + u.uses, 0);
  const u = usage.find((x) => x.moveId === id);
  return u ? `${Math.round((u.uses / total) * 100)}%` : '';
}

function buffText(buffs?: number[], target?: string, chance?: string) {
  if (!buffs || (buffs[0] === 0 && buffs[1] === 0)) return '';
  const who = target === 'opponent' ? 'rival' : 'propio';
  const parts = [];
  if (buffs[0]) parts.push(`Atq ${buffs[0] > 0 ? '+' : ''}${buffs[0]}`);
  if (buffs[1]) parts.push(`Def ${buffs[1] > 0 ? '+' : ''}${buffs[1]}`);
  const pct = chance ? `${Math.round(Number(chance) * 100)}%` : '';
  return `${parts.join(', ')} ${who} ${pct}`;
}

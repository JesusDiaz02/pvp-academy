import { useMemo, useState } from 'react';
import { addRound, deleteRound, pairingToMatches, saveSwissConfig, type Entry, type Match, type Player, type Tournament } from '../lib/tournaments';
import { cutRoundLabel, firstCutRound, nextCutRound, pairRound, recommendedCut, recommendedRounds, swissStandings, type SMatch } from '../lib/swiss';
import CopyCode from './CopyCode';
import MatchRow from './MatchRow';

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

type Next = { kind: 'round1' } | { kind: 'swiss'; round: number } | { kind: 'cut1' } | { kind: 'cutnext'; round: number } | { kind: 'wait'; pending: number } | { kind: 'done' };

/**
 * Torneo en formato suizo (+ fase final): la app empareja cada ronda, calcula la clasificación con
 * los desempates del manual de Play! Pokémon y arma la llave de eliminación directa.
 */
export default function SwissTournament({ t, players, matches, entries, uid, isAdmin }: { t: Tournament; players: Player[]; matches: Match[]; entries: Entry[]; uid?: string; isAdmin: boolean }) {
  const [busy, setBusy] = useState(false);
  const cfg = t.swiss ?? { rounds: recommendedRounds(players.length), cut: recommendedCut(players.length) };
  const live = t.status === 'en_curso';

  const names = useMemo(() => {
    const n: Record<string, string> = {};
    for (const m of matches) {
      n[m.a] = m.aName;
      if (m.b) n[m.b] = m.bName;
    }
    for (const p of players) n[p.uid] = p.name;
    return n;
  }, [matches, players]);
  const smatches: SMatch[] = useMemo(() => matches.map((m) => ({ round: m.round, a: m.a, b: m.b, winner: m.winner, score: m.score, bye: m.bye, stage: m.stage })), [matches]);
  const rows = useMemo(() => swissStandings(players, smatches, names), [players, smatches, names]);

  const swissMs = matches.filter((m) => m.stage !== 'final');
  const finalMs = matches.filter((m) => m.stage === 'final');
  const roundsOf = (ms: Match[]) => [...new Set(ms.map((m) => m.round))].sort((a, b) => a - b);
  const inRound = (r: number, ms: Match[]) => ms.filter((m) => m.round === r);
  const complete = (ms: Match[]) => ms.length > 0 && ms.every((m) => m.winner);
  const swissRounds = roundsOf(swissMs);
  const finalRounds = roundsOf(finalMs);
  const lastSwiss = swissRounds.at(-1) ?? 0;
  const lastFinal = finalRounds.at(-1);

  const next: Next = (() => {
    if (!swissRounds.length) return { kind: 'round1' };
    if (!finalMs.length) {
      const last = inRound(lastSwiss, swissMs);
      if (!complete(last)) return { kind: 'wait', pending: last.filter((m) => !m.winner).length };
      if (lastSwiss < cfg.rounds) return { kind: 'swiss', round: lastSwiss + 1 };
      return cfg.cut >= 2 ? { kind: 'cut1' } : { kind: 'done' };
    }
    const last = inRound(lastFinal!, finalMs);
    if (!complete(last)) return { kind: 'wait', pending: last.filter((m) => !m.winner).length };
    return last.length > 1 ? { kind: 'cutnext', round: lastFinal! + 1 } : { kind: 'done' };
  })();

  const champion = (() => {
    if (next.kind !== 'done') return undefined;
    if (finalMs.length) {
      const f = finalMs.find((m) => m.round === lastFinal);
      return f?.winner ? names[f.winner] : undefined;
    }
    return rows[0]?.name;
  })();

  const name = (u: string) => names[u] ?? '?';
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const generate = () =>
    act(async () => {
      if (next.kind === 'round1' || next.kind === 'swiss') {
        const round = next.kind === 'round1' ? 1 : next.round;
        const pairing = pairRound(players.map((p) => ({ uid: p.uid, name: p.name })), smatches, round);
        await addRound(t.id, round, 'suizo', pairingToMatches(pairing, name));
        if (pairing.rematches) alert(`Ojo: ${pairing.rematches} ${pairing.rematches === 1 ? 'pareja ya se había enfrentado' : 'parejas ya se habían enfrentado'}; no había otra forma de emparejar a todos.`);
      } else if (next.kind === 'cut1') {
        const ranked = rows.filter((r) => !r.dropped).slice(0, cfg.cut).map((r) => r.uid);
        if (ranked.length < cfg.cut) throw new Error(`Solo hay ${ranked.length} jugadores activos para una fase final de ${cfg.cut}.`);
        await addRound(t.id, lastSwiss + 1, 'final', firstCutRound(ranked).map((p) => ({ a: p.a, b: p.b, aName: name(p.a), bName: name(p.b), slot: p.slot })), cutRoundLabel(cfg.cut));
      } else if (next.kind === 'cutnext') {
        const prev = inRound(next.round - 1, finalMs);
        const pairs = nextCutRound(prev.map((m) => ({ slot: m.slot ?? 0, winner: m.winner! })));
        await addRound(t.id, next.round, 'final', pairs.map((p) => ({ a: p.a, b: p.b, aName: name(p.a), bName: name(p.b), slot: p.slot })), cutRoundLabel(prev.length));
      }
    });
  const redo = () =>
    act(async () => {
      const r = lastFinal ?? lastSwiss;
      const ms = inRound(r, lastFinal ? finalMs : swissMs);
      const done = ms.filter((m) => m.winner && !m.bye).length;
      if (!confirm(`¿Rehacer la ronda? Se borran sus ${ms.length} combates${done ? ` (incluidos ${done} con resultado)` : ''} y se vuelve a emparejar.`)) return;
      await deleteRound(t.id, ms.map((m) => m.id));
    });

  // ---- lo que ve el jugador: su combate de esta ronda
  const myOpen = uid ? matches.filter((m) => !m.bye && !m.winner && (m.a === uid || m.b === uid)).sort((a, b) => b.round - a.round)[0] : undefined;
  const lastRoundAll = swissRounds.length ? Math.max(lastSwiss, lastFinal ?? 0) : 0;
  const myBye = uid ? matches.find((m) => m.bye && m.a === uid && m.round === lastRoundAll) : undefined;
  const oppUid = myOpen ? (myOpen.a === uid ? myOpen.b : myOpen.a) : undefined;
  const oppEntry = entries.find((e) => e.uid === oppUid);

  const roundBlocks = [
    ...[...finalRounds].reverse().map((r) => ({ key: `f${r}`, title: inRound(r, finalMs)[0]?.label ?? 'Fase final', ms: inRound(r, finalMs), final: true })),
    ...[...swissRounds].reverse().map((r) => ({ key: `s${r}`, title: `Ronda ${r}${r === lastSwiss && !finalMs.length ? ` de ${cfg.rounds}` : ''}`, ms: inRound(r, swissMs), final: false })),
  ];

  return (
    <>
      <section className="card stack-sm">
        <h3>♟️ Formato suizo</h3>
        {t.status === 'inscripcion' ? (
          <p className="small">
            Con {players.length} {players.length === 1 ? 'inscrito' : 'inscritos'} serían <strong>{recommendedRounds(players.length)} rondas suizas</strong>
            {recommendedCut(players.length) ? (
              <>
                {' '}
                y <strong>Top {recommendedCut(players.length)}</strong> en eliminación directa
              </>
            ) : (
              ', sin fase final (gana el primero de la tabla)'
            )}
            , como en Play! Pokémon. Cuando el coach inicie el torneo, la app arma los emparejamientos de cada ronda.
          </p>
        ) : (
          <p className="small">
            {cfg.rounds} rondas suizas{cfg.cut >= 2 ? ` y fase final de ${cfg.cut} jugadores` : ', sin fase final'}. Todos juegan todas las rondas; se empareja por puntos y no se repite rival.
          </p>
        )}
        {champion && (
          <p className="winner-banner">
            🏆 Campeón: <strong>{champion}</strong>
          </p>
        )}
      </section>

      {isAdmin && live && (
        <section className="card stack-sm nextstep">
          <h4>Siguiente paso</h4>
          {next.kind === 'round1' && <SwissConfig t={t} players={players.length} cfg={cfg} busy={busy} />}
          {next.kind === 'wait' && (
            <p className="small">
              Faltan resultados de <strong>{next.pending}</strong> {next.pending === 1 ? 'combate' : 'combates'} para avanzar. Los jugadores los reportan; tú puedes registrarlos o corregirlos.
            </p>
          )}
          {next.kind === 'done' && <p className="small">{champion ? `Terminó: campeón ${champion}. ` : ''}Cuando quieras, pulsa "🏁 Terminar" arriba para cerrar el torneo.</p>}
          {(next.kind === 'round1' || next.kind === 'swiss' || next.kind === 'cut1' || next.kind === 'cutnext') && (
            <button className="btn" disabled={busy || players.length < 2} onClick={generate}>
              {next.kind === 'round1' ? '▶ Generar ronda 1' : next.kind === 'swiss' ? `▶ Generar ronda ${next.round}` : next.kind === 'cut1' ? `▶ Generar fase final (Top ${cfg.cut})` : `▶ Generar ${cutRoundLabel(inRound(next.round - 1, finalMs).length)}`}
            </button>
          )}
          {matches.length > 0 && (
            <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={redo}>
              Rehacer la última ronda
            </button>
          )}
        </section>
      )}

      {live && myOpen && (
        <section className="card stack-sm mybattle">
          <h4>⚔️ Tu combate{myOpen.stage === 'final' ? ` · ${myOpen.label}` : ` · ronda ${myOpen.round}`}</h4>
          <p>
            Rival: <strong>{names[oppUid!] ?? '?'}</strong>
          </p>
          {oppEntry?.trainerCode && (
            <p className="small">
              Código de entrenador: <CopyCode code={oppEntry.trainerCode} />
            </p>
          )}
          <p className="muted small">Cuando terminen, cualquiera de los dos reporta el resultado abajo, en su combate.</p>
        </section>
      )}
      {live && !myOpen && myBye && <p className="card small">🛋️ En la ronda {myBye.round} tienes pase: cuenta como victoria.</p>}

      {swissMs.some((m) => m.winner) && (
        <section className="card stack-sm">
          <h3>Clasificación</h3>
          <table className="mtable swiss-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Jugador</th>
                <th>G-P</th>
                <th>Pts</th>
                <th title="% de victorias de los rivales (1.er desempate)">%Riv</th>
                <th title="% de victorias de los rivales de los rivales (2.º desempate)">%RR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.uid} className={`${cfg.cut >= 2 && r.rank === cfg.cut ? 'cutline' : ''} ${cfg.cut >= 2 && r.rank <= cfg.cut && !r.dropped ? 'incut' : ''}`}>
                  <td>{r.rank}</td>
                  <td className="swiss-name">
                    {r.name}
                    {r.dropped && <span className="muted small"> (retirado)</span>}
                    {r.byes > 0 && <span className="muted small" title="Pase automático"> 🛋️</span>}
                  </td>
                  <td>
                    {r.wins}-{r.losses}
                  </td>
                  <td>
                    <strong>{r.points}</strong>
                  </td>
                  <td className="small">{pct(r.owp)}</td>
                  <td className="small">{pct(r.oowp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <details className="small">
            <summary>¿Cómo se ordena?</summary>
            <p className="muted small">
              Victoria = 3 puntos (el pase cuenta como victoria). Si empatan en puntos: 1.º % de victorias de los rivales (%Riv), 2.º % de victorias de los rivales de sus rivales (%RR) y, si solo dos
              siguen empatados y ya jugaron entre sí, gana quien venció al otro. El pase no cuenta en los desempates. Cada rival se valora entre 25 % y 100 % (75 % máx. si se retiró).
              {cfg.cut >= 2 ? ` Los primeros ${cfg.cut} pasan a la fase final.` : ''}
            </p>
          </details>
        </section>
      )}
      {roundBlocks.map((b, i) => (
        <details key={b.key} className="card roundbox" open={i === 0 || !complete(b.ms)}>
          <summary>
            <h3>{b.title}</h3>
            {complete(b.ms) ? <span className="pill up">Completa</span> : <span className="pill warn">{b.ms.filter((m) => !m.winner).length} pendientes</span>}
          </summary>
          <div className="stack-sm" style={{ marginTop: '.5rem' }}>
            {b.ms.map((m) => (
              <MatchRow key={m.id} t={t} m={m} uid={uid} isAdmin={isAdmin} />
            ))}
          </div>
        </details>
      ))}
    </>
  );
}

/** Rondas y fase final del torneo: vienen recomendadas por el manual y el coach las puede cambiar antes de la ronda 1. */
function SwissConfig({ t, players, cfg, busy }: { t: Tournament; players: number; cfg: { rounds: number; cut: number }; busy: boolean }) {
  const [rounds, setRounds] = useState(String(cfg.rounds));
  const [cut, setCut] = useState(String(cfg.cut));
  const [saved, setSaved] = useState(false);
  const cuts = [0, 2, 4, 8, 16].filter((c) => c <= players);
  const changed = Number(rounds) !== cfg.rounds || Number(cut) !== cfg.cut;
  return (
    <div className="stack-sm">
      <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.8rem' }}>
        <label className="field" style={{ maxWidth: '8rem' }}>
          <span className="small">Rondas suizas</span>
          <input type="number" min={1} max={10} value={rounds} onChange={(e) => { setRounds(e.target.value); setSaved(false); }} aria-label="Rondas suizas" />
        </label>
        <label className="field">
          <span className="small">Fase final</span>
          <select value={cut} onChange={(e) => { setCut(e.target.value); setSaved(false); }} aria-label="Fase final">
            {cuts.map((c) => (
              <option key={c} value={c}>
                {c === 0 ? 'Sin fase final' : c === 2 ? 'Solo la final' : `Top ${c}`}
              </option>
            ))}
          </select>
        </label>
        {changed && (
          <button
            className="btn ghost small"
            disabled={busy || !(Number(rounds) >= 1)}
            onClick={async () => {
              await saveSwissConfig(t.id, { rounds: Math.min(Math.max(Number(rounds), 1), 10), cut: Number(cut) });
              setSaved(true);
            }}
          >
            Guardar
          </button>
        )}
      </div>
      <p className="muted small">
        Recomendado por el manual de Pokémon GO para {players} jugadores: {recommendedRounds(players)} rondas y {recommendedCut(players) ? `Top ${recommendedCut(players)}` : 'sin fase final'}.{saved ? ' ✅ Guardado' : ''}
      </p>
    </div>
  );
}

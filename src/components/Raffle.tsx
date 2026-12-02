import { useEffect, useMemo, useRef, useState } from 'react';
import { emptyRaffle, raffleCandidates, saveRaffle, spinRaffle, type Player, type Raffle as RaffleT, type Tournament } from '../lib/tournaments';

const COLORS = ['#3d7dca', '#ffcb05', '#e5484d', '#3fa129', '#9141cb', '#ff8000', '#3dcef3', '#ef4179', '#60a1b8', '#d6b800'];
const SPIN_MS = 5500;

/**
 * Sorteo de premios con ruleta. El coach elige quiénes entran y los premios; al girar,
 * el ganador se guarda en Firestore y la ruleta gira igual para todos los que miran.
 */
export default function Raffle({ t, players, isAdmin }: { t: Tournament; players: Player[]; isAdmin: boolean }) {
  const r = t.raffle;
  const names = useMemo(() => Object.fromEntries(players.map((p) => [p.uid, p.name])), [players]);
  const [editing, setEditing] = useState(false);
  if (!r?.pool.length && !r?.winners.length) {
    if (!isAdmin) return null;
    return (
      <section className="card stack-sm">
        <h3>🎁 Sorteo de premios</h3>
        {editing ? (
          <RaffleConfig t={t} players={players} onDone={() => setEditing(false)} />
        ) : (
          <>
            <p className="muted small">Arma una ruleta con los participantes que quieras y sortea los premios. Todos los del grupo la ven girar en vivo.</p>
            <button className="btn" onClick={() => setEditing(true)} disabled={players.length === 0}>
              Armar sorteo
            </button>
          </>
        )}
      </section>
    );
  }
  return (
    <section className="card stack-sm raffle">
      <div className="row-between">
        <h3>🎁 Sorteo de premios</h3>
        {isAdmin && !editing && (
          <button className="btn ghost small" onClick={() => setEditing(true)}>
            Configurar
          </button>
        )}
      </div>
      {editing ? <RaffleConfig t={t} players={players} onDone={() => setEditing(false)} /> : <Wheel tid={t.id} r={r!} names={names} isAdmin={isAdmin} />}
    </section>
  );
}

function Wheel({ tid, r, names, isAdmin }: { tid: string; r: RaffleT; names: Record<string, string>; isAdmin: boolean }) {
  const candidates = raffleCandidates(r);
  const [rotation, setRotation] = useState(0);
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'result'>('idle');
  const [busy, setBusy] = useState(false);
  const seen = useRef(r.spin?.id); // al abrir la página no se re-anima el último giro
  const spin = r.spin;

  // Nuevo giro (de este dispositivo o de otro): animar hasta el ganador guardado
  useEffect(() => {
    if (!spin || spin.id === seen.current) return;
    seen.current = spin.id;
    const n = spin.pool.length;
    const i = spin.pool.indexOf(spin.winner);
    const slice = 360 / n;
    const jitter = (Math.random() - 0.5) * slice * 0.6; // que no caiga siempre en el centro exacto
    setRotation((cur) => cur - (cur % 360) + 360 * 6 + (360 - (i + 0.5) * slice) + jitter);
    setPhase('spinning');
    const id = setTimeout(() => setPhase('result'), SPIN_MS);
    return () => clearTimeout(id);
  }, [spin]);

  const showing = phase !== 'idle' && spin ? spin.pool : candidates;
  const label = (u: string) => (phase !== 'idle' && spin ? spin.names[u] : names[u]) ?? '?';
  const nextPrize = r.prizes[r.winners.length] ?? `Premio ${r.winners.length + 1}`;

  const doSpin = async () => {
    setBusy(true);
    try {
      await spinRaffle(tid, r, names);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-sm">
      <div className="wheelwrap">
        <div className="pointer" aria-hidden>
          ▼
        </div>
        <svg viewBox="-110 -110 220 220" className="wheel" role="img" aria-label="Ruleta del sorteo">
          <g style={{ transform: `rotate(${rotation}deg)`, transition: phase === 'spinning' ? `transform ${SPIN_MS}ms cubic-bezier(.15,.85,.2,1)` : 'none' }}>
            {showing.length === 1 ? (
              <circle r={100} fill={COLORS[0]} />
            ) : (
              showing.map((u, i) => {
                const a0 = ((i / showing.length) * 360 - 90) * (Math.PI / 180);
                const a1 = (((i + 1) / showing.length) * 360 - 90) * (Math.PI / 180);
                const large = 360 / showing.length > 180 ? 1 : 0;
                return (
                  <path
                    key={u}
                    d={`M0 0 L${100 * Math.cos(a0)} ${100 * Math.sin(a0)} A100 100 0 ${large} 1 ${100 * Math.cos(a1)} ${100 * Math.sin(a1)} Z`}
                    fill={COLORS[i % COLORS.length]}
                    stroke="#0f1124"
                    strokeWidth={1}
                    className={phase === 'result' && spin?.winner === u ? 'win' : ''}
                  />
                );
              })
            )}
            {showing.map((u, i) => {
              const mid = ((i + 0.5) / showing.length) * 360 - 90;
              const txt = label(u);
              return (
                <text key={u} transform={`rotate(${mid}) translate(58 0)`} textAnchor="middle" dominantBaseline="middle" className="wheeltext" fontSize={showing.length > 14 ? 6 : showing.length > 8 ? 8 : 10}>
                  {txt.length > 12 ? txt.slice(0, 11) + '…' : txt}
                </text>
              );
            })}
          </g>
          <circle r={12} fill="#0f1124" stroke="#ffcb05" strokeWidth={2} />
        </svg>
      </div>

      {phase === 'result' && spin && (
        <p className="winner-banner">
          🎉 <strong>{spin.names[spin.winner]}</strong> gana <strong>{spin.prize}</strong>
        </p>
      )}
      {phase === 'spinning' && <p className="center muted">Girando…</p>}

      <p className="muted small center">
        {candidates.length} en la ruleta{r.unique ? ' (quien gana sale de la ruleta)' : ''} · Siguiente premio: <strong>{nextPrize}</strong>
      </p>
      {isAdmin && (
        <button className="btn spin-btn" disabled={busy || phase === 'spinning' || candidates.length === 0} onClick={doSpin}>
          {candidates.length === 0 ? 'No quedan participantes' : '🎡 Girar'}
        </button>
      )}

      {r.winners.length > 0 && (
        <div>
          <h4>Ganadores</h4>
          <ol className="winners">
            {r.winners.map((w, i) => (
              // El último ganador se muestra recién cuando la ruleta termina de girar
              <li key={w.at} className={phase === 'spinning' && i === r.winners.length - 1 ? 'hidden-winner' : ''}>
                <strong>{w.name}</strong> — {w.prize}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}

function RaffleConfig({ t, players, onDone }: { t: Tournament; players: Player[]; onDone: () => void }) {
  const cur = t.raffle ?? emptyRaffle();
  const [pool, setPool] = useState<Set<string>>(() => new Set(cur.pool.length ? cur.pool : players.map((p) => p.uid)));
  const [prizes, setPrizes] = useState(cur.prizes.join('\n'));
  const [unique, setUnique] = useState(cur.unique);
  const [busy, setBusy] = useState(false);
  const sorted = [...players].sort((a, b) => a.name.localeCompare(b.name));
  const toggle = (u: string) => setPool((s) => {
    const n = new Set(s);
    if (n.has(u)) n.delete(u);
    else n.add(u);
    return n;
  });
  const save = async (resetWinners = false) => {
    setBusy(true);
    try {
      await saveRaffle(t.id, {
        ...cur,
        pool: sorted.filter((p) => pool.has(p.uid)).map((p) => p.uid),
        prizes: prizes.split('\n').map((x) => x.trim()).filter(Boolean),
        unique,
        ...(resetWinners ? { winners: [], spin: undefined } : {}),
      });
      onDone();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="stack-sm">
      <div className="row-between">
        <strong className="small">¿Quiénes entran? ({pool.size})</strong>
        <span>
          <button type="button" className="btn ghost small" onClick={() => setPool(new Set(players.map((p) => p.uid)))}>
            Todos
          </button>{' '}
          <button type="button" className="btn ghost small" onClick={() => setPool(new Set())}>
            Ninguno
          </button>
        </span>
      </div>
      <div className="raffle-pool">
        {sorted.map((p) => (
          <label key={p.uid} className="check small">
            <input type="checkbox" checked={pool.has(p.uid)} onChange={() => toggle(p.uid)} />
            {p.name}
          </label>
        ))}
      </div>
      <label className="field">
        <span className="small">Premios, en el orden en que se sortean (uno por línea)</span>
        <textarea rows={3} value={prizes} onChange={(e) => setPrizes(e.target.value)} placeholder={'Pase de incursión remota\nIncienso\nCaramelo raro'} />
      </label>
      <label className="check small">
        <input type="checkbox" checked={unique} onChange={(e) => setUnique(e.target.checked)} />
        Quien gana sale de la ruleta (no puede ganar dos veces)
      </label>
      <div className="row-between">
        <button className="btn" disabled={busy || pool.size === 0} onClick={() => save()}>
          Guardar
        </button>
        <button type="button" className="btn ghost small" onClick={onDone}>
          Cancelar
        </button>
      </div>
      {cur.winners.length > 0 && (
        <button
          type="button"
          className="btn danger small"
          disabled={busy}
          onClick={() => confirm('¿Borrar los ganadores y empezar el sorteo de cero?') && save(true)}
        >
          Reiniciar ganadores ({cur.winners.length})
        </button>
      )}
    </div>
  );
}

import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDb } from '../lib/data';
import { IV_FLOORS, rankAllIVs } from '../lib/pvpmath';
import { Loading, PokeSearch, Sprite, TypeBadge } from '../components/ui';

const CAPS = [
  { cp: 500, label: 'Little (500)' },
  { cp: 1500, label: 'Super (1500)' },
  { cp: 2500, label: 'Ultra (2500)' },
  { cp: 10000, label: 'Master' },
];

export default function IVCalc() {
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const nav = useNavigate();
  const { data: db, error } = useDb();
  const cp = Number(sp.get('cp') ?? 1500);
  const [maxLevel, setMaxLevel] = useState(51);
  const [floor, setFloor] = useState(0);
  const [mine, setMine] = useState({ atk: 0, def: 15, hp: 15 });
  const [showTop, setShowTop] = useState(20);

  const p = id ? db?.byId.get(id) : undefined;
  const ranks = useMemo(() => (p ? rankAllIVs(p.baseStats, cp, maxLevel, floor) : []), [p, cp, maxLevel, floor]);
  const mineResult = ranks.find((r) => r.ivs.atk === mine.atk && r.ivs.def === mine.def && r.ivs.hp === mine.hp);

  if (!db) return <Loading error={error} />;

  const setIv = (k: keyof typeof mine, v: string) => setMine({ ...mine, [k]: Math.max(0, Math.min(15, Number(v) || 0)) });

  return (
    <div className="stack">
      <h2>Calculadora de IVs</h2>
      <PokeSearch db={db} onSelect={(x) => nav(`/ivs/${x.speciesId}?cp=${cp}`)} />

      {!p ? (
        <p className="muted">Busca un Pokémon para ver su ranking de IVs.</p>
      ) : (
        <>
          <section className="card detail-head">
            <Sprite p={p} size={64} />
            <div>
              <Link to={`/pokemon/${p.speciesId}`}>
                <strong>{p.speciesName}</strong>
              </Link>
              <div>{p.types.map((t) => <TypeBadge key={t} type={t} />)}</div>
              <span className="muted small">
                Base {p.baseStats.atk}/{p.baseStats.def}/{p.baseStats.hp}
              </span>
            </div>
          </section>

          <div className="filters">
            <select value={cp} onChange={(e) => setSp({ cp: e.target.value })}>
              {CAPS.map((c) => (
                <option key={c.cp} value={c.cp}>
                  {c.label}
                </option>
              ))}
            </select>
            <select value={maxLevel} onChange={(e) => setMaxLevel(Number(e.target.value))}>
              <option value={40}>Nivel máx 40</option>
              <option value={41}>Nivel máx 41 (compañero)</option>
              <option value={50}>Nivel máx 50 (caramelos XL)</option>
              <option value={51}>Nivel máx 51 (XL + compañero)</option>
            </select>
            <select value={floor} onChange={(e) => setFloor(Number(e.target.value))}>
              {IV_FLOORS.map((f) => (
                <option key={f.value} value={f.value}>
                  IV mín: {f.label}
                </option>
              ))}
            </select>
          </div>

          <section className="card">
            <h3>Tus IVs</h3>
            <div className="ivinputs">
              {(['atk', 'def', 'hp'] as const).map((k) => (
                <label key={k}>
                  {{ atk: 'Ataque', def: 'Defensa', hp: 'PS' }[k]}
                  <input type="number" min={0} max={15} inputMode="numeric" value={mine[k]} onChange={(e) => setIv(k, e.target.value)} />
                </label>
              ))}
            </div>
            {mineResult ? (
              <div className="ivresult">
                <div>
                  <span className="big">#{mineResult.rank}</span>
                  <span className="muted small"> de {ranks.length}</span>
                </div>
                <div>
                  <span className="big">{mineResult.pct.toFixed(2)}%</span>
                  <span className="muted small"> del rank 1</span>
                </div>
                <div className="small">
                  Nivel <strong>{mineResult.level}</strong> · <strong>{mineResult.cp}</strong> PC
                  <br />
                  Atq {mineResult.stats.atk.toFixed(2)} · Def {mineResult.stats.def.toFixed(2)} · PS {mineResult.stats.hp}
                </div>
              </div>
            ) : (
              <p className="muted small">
                {mine.atk < floor || mine.def < floor || mine.hp < floor
                  ? 'Esos IVs están por debajo del mínimo elegido.'
                  : 'Con esos IVs no entra en esta liga ni a nivel 1.'}
              </p>
            )}
          </section>

          <section className="card">
            <h3>Mejores IVs</h3>
            <table className="ivtable">
              <thead>
                <tr>
                  <th>#</th>
                  <th>IVs</th>
                  <th>Nivel</th>
                  <th>PC</th>
                  <th>Atq</th>
                  <th>Def</th>
                  <th>PS</th>
                  <th>%</th>
                </tr>
              </thead>
              <tbody>
                {ranks.slice(0, showTop).map((r) => (
                  <tr key={`${r.ivs.atk}-${r.ivs.def}-${r.ivs.hp}`} className={r === mineResult ? 'highlight' : ''} onClick={() => setMine(r.ivs)}>
                    <td>{r.rank}</td>
                    <td>
                      <strong>
                        {r.ivs.atk}/{r.ivs.def}/{r.ivs.hp}
                      </strong>
                    </td>
                    <td>{r.level}</td>
                    <td>{r.cp}</td>
                    <td>{r.stats.atk.toFixed(1)}</td>
                    <td>{r.stats.def.toFixed(1)}</td>
                    <td>{r.stats.hp}</td>
                    <td>{r.pct.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {showTop < 100 && (
              <button className="btn ghost" onClick={() => setShowTop(100)}>
                Ver top 100
              </button>
            )}
            <p className="muted small">El ranking ordena por stat product (Atq × Def × PS). Toca una fila para cargarla arriba.</p>
          </section>
        </>
      )}
    </div>
  );
}

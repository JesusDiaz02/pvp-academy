import { useSearchParams } from 'react-router-dom';
import { useDb } from '../lib/data';
import { fmtMult, goMult, TYPE_ES, TYPES } from '../lib/typechart';
import TypeMatchups from '../components/TypeMatchups';
import { PokeSearch, TypeBadge } from '../components/ui';

const ABBR: Record<string, string> = {
  normal: 'NOR', fire: 'FUE', water: 'AGU', electric: 'ELÉ', grass: 'PLA', ice: 'HIE', fighting: 'LUC', poison: 'VEN', ground: 'TIE',
  flying: 'VOL', psychic: 'PSÍ', bug: 'BIC', rock: 'ROC', ghost: 'FAN', dragon: 'DRA', dark: 'SIN', steel: 'ACE', fairy: 'HAD',
};

export default function TypeChart() {
  const { data: db } = useDb();
  const [params, setParams] = useSearchParams();
  const selected = (params.get('t') ?? '').split(',').filter((t) => (TYPES as readonly string[]).includes(t)).slice(0, 2);
  const from = params.get('p');
  const set = (types: string[], pokemon?: string) => setParams(types.length ? { t: types.join(','), ...(pokemon ? { p: pokemon } : {}) } : {}, { replace: true });

  const toggle = (t: string) => {
    if (selected.includes(t)) set(selected.filter((x) => x !== t));
    else set(selected.length >= 2 ? [selected[1], t] : [...selected, t]);
  };

  return (
    <div className="stack">
      <h2>Tabla de tipos</h2>
      <section className="card stack-sm">
        <p className="muted small">Elige uno o dos tipos (o busca un Pokémon) para ver qué le hace daño, qué resiste y por qué.</p>
        <div className="typepicker">
          {TYPES.map((t) => (
            <button key={t} type="button" className={`typepick ${selected.includes(t) ? 'on' : ''}`} onClick={() => toggle(t)} aria-pressed={selected.includes(t)}>
              <TypeBadge type={t} />
            </button>
          ))}
        </div>
        {db && <PokeSearch db={db} onSelect={(p) => set(p.types, p.speciesName)} placeholder="…o busca un Pokémon" />}
        {selected.length > 0 && (
          <div className="row-between">
            <span>
              {from && <strong>{from}: </strong>}
              {selected.map((t) => (
                <TypeBadge key={t} type={t} />
              ))}
            </span>
            <button className="btn ghost small" onClick={() => set([])}>
              Limpiar
            </button>
          </div>
        )}
      </section>

      {selected.length > 0 && (
        <>
          <section className="card stack-sm">
            <h3>🛡️ Al defender</h3>
            <p className="muted small">Cuánto daño recibe {selected.length > 1 ? 'esta combinación' : 'este tipo'} según el tipo del ataque. En dos tipos, los multiplicadores se multiplican entre sí.</p>
            <TypeMatchups types={selected} explain="open" />
          </section>

          <section className="card stack-sm">
            <h3>⚔️ Al atacar</h3>
            <p className="muted small">Cada ataque tiene un solo tipo, así que se mira cada tipo por separado.</p>
            {selected.map((atk) => (
              <Offense key={atk} atk={atk} />
            ))}
          </section>
        </>
      )}

      <section className="card stack-sm">
        <h3>Tabla completa</h3>
        <p className="muted small">
          Fila = tipo del ataque, columna = tipo del que recibe. <span className="cell weak">×1.6</span> súper eficaz ·{' '}
          <span className="cell resist">×0.625</span> poco eficaz · <span className="cell immune">×0.39</span> muy poco eficaz (inmune en la saga principal).
        </p>
        <div className="chartwrap">
          <table className="fullchart">
            <thead>
              <tr>
                <th className="corner">ATQ↓<br />DEF→</th>
                {TYPES.map((d) => (
                  <th key={d} className={selected.includes(d) ? 'hl' : ''} title={TYPE_ES[d]}>
                    <span className={`type t-${d} vert`}>{ABBR[d]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {TYPES.map((a) => (
                <tr key={a} className={selected.includes(a) ? 'hl' : ''}>
                  <th title={TYPE_ES[a]}>
                    <span className={`type t-${a}`}>{ABBR[a]}</span>
                  </th>
                  {TYPES.map((d) => {
                    const m = goMult(a, d);
                    const cls = m > 1 ? 'weak' : m < 0.5 ? 'immune' : m < 1 ? 'resist' : '';
                    return (
                      <td key={d} className={`cell ${cls} ${selected.includes(d) ? 'hlc' : ''}`} title={`${TYPE_ES[a]} → ${TYPE_ES[d]}: ${fmtMult(m)}`}>
                        {m > 1 ? '▲' : m < 0.5 ? '✕' : m < 1 ? '▼' : ''}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Offense({ atk }: { atk: string }) {
  const by = (pred: (m: number) => boolean) => TYPES.filter((d) => pred(goMult(atk, d)));
  const rows = [
    { label: 'Súper eficaz (×1.6) contra', list: by((m) => m > 1), cls: 'pos' },
    { label: 'Poco eficaz (×0.625) contra', list: by((m) => m < 1 && m > 0.5), cls: 'neg' },
    { label: 'Muy poco eficaz (×0.39) contra', list: by((m) => m < 0.5), cls: 'neg' },
  ];
  return (
    <table className="mtable">
      <caption>
        Ataques de tipo <TypeBadge type={atk} />
      </caption>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label}>
            <th className={`small ${r.cls}`}>{r.label}</th>
            <td>{r.list.length ? r.list.map((d) => <TypeBadge key={d} type={d} />) : <span className="muted small">—</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

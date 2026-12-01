import { defensiveMatchups, fmtMult, MULT_GROUPS, TYPE_ES, type Matchup } from '../lib/typechart';
import { TypeBadge } from './ui';

const inGroup = (m: number, g: (typeof MULT_GROUPS)[number]) => m >= g.min && m < ('max' in g ? g.max : Infinity);

/** Explicación corta de un multiplicador: "×1.6 contra Fuego · ×1.6 contra Volador". */
function why(x: Matchup) {
  return x.parts
    .filter((p) => p.mult !== 1)
    .map((p) => `${fmtMult(p.mult)} contra ${TYPE_ES[p.def]}${p.immune ? ' (inmune en la saga principal)' : ''}`)
    .join(' · ');
}

/**
 * Debilidades y resistencias de un tipo o combinación de tipos, en forma de tabla
 * agrupada por multiplicador. Con `explain`, agrega el "por qué" de cada tipo atacante.
 */
export default function TypeMatchups({ types, explain = 'toggle' }: { types: string[]; explain?: 'toggle' | 'open' | 'none' }) {
  const all = defensiveMatchups(types);
  const groups = MULT_GROUPS.map((g) => ({ ...g, items: all.filter((x) => inGroup(x.mult, g)).sort((a, b) => b.mult - a.mult) })).filter((g) => g.items.length);
  const neutral = all.filter((x) => !MULT_GROUPS.some((g) => inGroup(x.mult, g)));
  const relevant = all.filter((x) => x.mult !== 1).sort((a, b) => b.mult - a.mult);

  const whyTable = (
    <table className="mtable why">
      <thead>
        <tr>
          <th>Ataque</th>
          <th>Daño</th>
          <th>Por qué</th>
        </tr>
      </thead>
      <tbody>
        {relevant.map((x) => (
          <tr key={x.atk}>
            <td>
              <TypeBadge type={x.atk} />
            </td>
            <td className={x.mult > 1 ? 'neg' : 'pos'}>{fmtMult(x.mult)}</td>
            <td className="small">
              {why(x)}
              {x.parts.length > 1 && x.parts.some((p) => p.mult > 1) && x.parts.some((p) => p.mult < 1) && <span className="muted"> (se compensan)</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );

  return (
    <div className="stack-sm">
      <table className="mtable">
        <tbody>
          {groups.map((g) => (
            <tr key={g.label} className={g.kind}>
              <th>
                <span className={`mult ${g.kind}`}>{fmtMult(g.items[0].mult)}</span>
                <span className="small">{g.label}</span>
              </th>
              <td>
                {g.items.map((x) => (
                  <span key={x.atk} className="mitem">
                    <TypeBadge type={x.atk} />
                    {g.items.some((y) => y.mult !== x.mult) && <span className="muted small">{fmtMult(x.mult)}</span>}
                  </span>
                ))}
              </td>
            </tr>
          ))}
          <tr>
            <th>
              <span className="mult">×1</span>
              <span className="small">Neutro</span>
            </th>
            <td className="muted small">{neutral.map((x) => TYPE_ES[x.atk]).join(', ') || '—'}</td>
          </tr>
        </tbody>
      </table>
      {explain === 'open' && relevant.length > 0 && whyTable}
      {explain === 'toggle' && relevant.length > 0 && (
        <details>
          <summary className="small">¿Por qué?</summary>
          {whyTable}
        </details>
      )}
    </div>
  );
}

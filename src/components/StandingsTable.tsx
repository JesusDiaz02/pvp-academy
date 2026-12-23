import type { Row } from '../lib/swiss';

const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;

/**
 * Clasificación con los desempates del programa oficial de Play! Pokémon (la usan el formato suizo y el manual).
 * `cut` marca los que pasan a una fase final (si la hay).
 */
export default function StandingsTable({ rows, cut = 0 }: { rows: Row[]; cut?: number }) {
  return (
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
            <tr key={r.uid} className={`${cut >= 2 && r.rank === cut ? 'cutline' : ''} ${cut >= 2 && r.rank <= cut && !r.dropped ? 'incut' : ''}`}>
              <td>{r.rank}</td>
              <td className="swiss-name">
                {r.name}
                {r.dropped && <span className="muted small"> (retirado)</span>}
                {r.byes > 0 && (
                  <span className="muted small" title="Pase automático">
                    {' '}
                    🛋️
                  </span>
                )}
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
          Victoria = 3 puntos (el pase cuenta como victoria). Si empatan en puntos: 1.º % de victorias de los rivales (%Riv), 2.º % de victorias de los rivales de sus rivales (%RR) y, si solo dos siguen
          empatados y ya jugaron entre sí, gana quien venció al otro. La ronda del pase no se incluye en los desempates. Cada rival se valora entre 25 % y 100 % (75 % máx. si se retiró).
          {cut >= 2 ? ` Los primeros ${cut} pasan a la fase final.` : ''}
        </p>
      </details>
    </section>
  );
}

import { useState } from 'react';
import { CATEGORY_ES } from '../../lib/season';
import { useAudit } from '../../lib/seasonData';
import { Loading } from '../ui';

const show = (v: unknown) => (v === null || v === undefined ? '—' : v === true ? 'sí' : v === false ? 'no' : String(v).replace('.', ','));

/** Historial de cambios: quién, qué categoría, valor anterior y nuevo, motivo y cuándo. Solo se agrega, nunca se edita. */
export default function AuditTab({ b }: { b: unknown }) {
  void b;
  const { data, error } = useAudit();
  const [who, setWho] = useState('');
  const [cat, setCat] = useState('');
  if (!data) return <Loading error={error} />;
  const players = [...new Set(data.map((a) => a.playerName).filter(Boolean))].sort() as string[];
  const rows = data.filter((a) => (!who || a.playerName === who) && (!cat || a.category === cat));
  return (
    <section className="card stack-sm">
      <h3>Historial de cambios</h3>
      <div className="filters">
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrar por jugador">
          <option value="">Todos los jugadores</option>
          {players.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Filtrar por categoría">
          <option value="">Todas las categorías</option>
          {Object.entries(CATEGORY_ES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
          <option value="sesion">Sesión</option>
          <option value="temporada">Temporada</option>
        </select>
      </div>
      {rows.length === 0 && <p className="muted small">No hay cambios registrados.</p>}
      <ul className="auditlist">
        {rows.map((a) => (
          <li key={a.id} className="audititem">
            <div className="row-between">
              <strong className="small">
                {a.action}
                {a.exception && <span className="pill warn"> excepción</span>}
              </strong>
              <span className="muted small">{new Date(a.at).toLocaleString('es')}</span>
            </div>
            <div className="small">
              {a.playerName && <span>{a.playerName} · </span>}
              {a.category && <span>{a.category in CATEGORY_ES ? CATEGORY_ES[a.category as keyof typeof CATEGORY_ES] : a.category === 'sesion' ? 'Sesión' : 'Temporada'}</span>}
              {a.sessionNumber !== undefined && <span> · sesión {a.sessionNumber}</span>}
              {a.field && <span> · {a.field}</span>}
            </div>
            {(a.before !== undefined || a.after !== undefined) && (
              <div className="small">
                <span className="muted">Antes:</span> {show(a.before)} <span className="muted">→ Ahora:</span> <strong>{show(a.after)}</strong>
              </div>
            )}
            <div className="small muted">
              Motivo: {a.reason || '—'} · Responsable: {a.byName}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

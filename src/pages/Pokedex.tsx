import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDb } from '../lib/data';
import { TYPES, TYPE_ES } from '../lib/typechart';
import { Loading, Sprite, TypeBadge } from '../components/ui';

export default function Pokedex() {
  const { data: db, error } = useDb();
  const [q, setQ] = useState('');
  const [type, setType] = useState('');
  const [shadow, setShadow] = useState(false);
  const [limit, setLimit] = useState(60);

  const list = useMemo(() => {
    if (!db) return [];
    const n = q.trim().toLowerCase();
    return db.pokemon.filter(
      (p) =>
        (shadow || !p.speciesId.endsWith('_shadow')) &&
        (!type || p.types.includes(type)) &&
        (!n || p.speciesName.toLowerCase().includes(n) || String(p.dex) === n),
    );
  }, [db, q, type, shadow]);

  if (!db) return <Loading error={error} />;
  return (
    <div className="stack">
      <div className="row-between">
        <h2>Pokédex PvP</h2>
        <Link to="/tipos" className="small">
          🎨 Tabla de tipos →
        </Link>
      </div>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre o número…" />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">Todos los tipos</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_ES[t]}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} /> Oscuros
        </label>
      </div>
      <div className="dexgrid">
        {list.slice(0, limit).map((p) => (
          <Link key={p.speciesId} to={`/pokemon/${p.speciesId}`} className="card dexcard">
            <Sprite p={p} size={56} />
            <span className="muted small">#{p.dex}</span>
            <strong className="small">{p.speciesName}</strong>
            <div>{p.types.map((t) => <TypeBadge key={t} type={t} />)}</div>
          </Link>
        ))}
      </div>
      {list.length > limit && (
        <button className="btn ghost" onClick={() => setLimit(limit + 120)}>
          Ver más ({list.length - limit})
        </button>
      )}
    </div>
  );
}

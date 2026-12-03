import { useMemo, useState } from 'react';
import { useMoveLabel } from '../lib/prefs';
import { TYPE_ES } from '../lib/typechart';
import { spriteUrl, type Db } from '../lib/data';
import type { League, Move, Pokemon } from '../lib/types';

export function TypeBadge({ type }: { type: string }) {
  return <span className={`type t-${type}`}>{TYPE_ES[type] ?? type}</span>;
}

export function Sprite({ p, size = 40 }: { p: Pokemon; size?: number }) {
  const id = p.spriteId ?? p.dex;
  return (
    <img
      className="sprite"
      src={spriteUrl(id)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      // Si el sprite de la forma no carga, el del número de Pokédex es mejor que nada
      onError={(e) => {
        const img = e.currentTarget;
        if (id !== p.dex && !img.dataset.fallback) {
          img.dataset.fallback = '1';
          img.src = spriteUrl(p.dex);
        }
      }}
    />
  );
}

export function MoveName({ m, elite }: { m?: Move; elite?: boolean }) {
  const label = useMoveLabel();
  if (!m) return <span className="muted">—</span>;
  const shown = label(m);
  return (
    <span className={`move t-${m.type}-text`} title={shown !== m.name ? m.name : undefined}>
      {shown}
      {elite && <span title="Movimiento élite / legado (requiere MT élite)"> ★</span>}
    </span>
  );
}

export function Loading({ error }: { error?: string }) {
  return error ? <p className="error">⚠️ {error}</p> : <p className="muted">Cargando…</p>;
}

export function LeagueSelect({ db, value, onChange, coreOnly }: { db: Db; value: string; onChange: (id: string) => void; coreOnly?: boolean }) {
  const core = db.leagues.filter((l) => l.core);
  const themed = db.leagues.filter((l) => !l.core);
  const label = (l: League) => `${l.title} (${l.cp >= 10000 ? 'sin límite' : l.cp + ' PC'})`;
  // Copa terminada (p. ej. un equipo viejo): se muestra igual para no perder el valor.
  const retired = !db.leagueById.has(value) ? db.retiredById.get(value) : undefined;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {retired && (
        <optgroup label="Copa terminada">
          <option value={retired.id}>{label(retired)} · terminada</option>
        </optgroup>
      )}
      <optgroup label="Ligas">
        {core.map((l) => (
          <option key={l.id} value={l.id}>
            {label(l)}
          </option>
        ))}
      </optgroup>
      {!coreOnly && (
        <optgroup label="Copas temáticas / eventos">
          {themed.map((l) => (
            <option key={l.id} value={l.id}>
              {label(l)}
            </option>
          ))}
        </optgroup>
      )}
    </select>
  );
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Buscador de Pokémon con sugerencias. */
export function PokeSearch({ db, onSelect, placeholder = 'Buscar Pokémon…', allowed }: { db: Db; onSelect: (p: Pokemon) => void; placeholder?: string; allowed?: Set<string> }) {
  const [q, setQ] = useState('');
  const results = useMemo(() => {
    const n = norm(q.trim());
    if (!n) return [];
    const list = allowed ? db.pokemon.filter((p) => allowed.has(p.speciesId)) : db.pokemon;
    return list.filter((p) => norm(p.speciesName).includes(n) || String(p.dex) === n).slice(0, 12);
  }, [q, db, allowed]);
  return (
    <div className="pokesearch">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
      {results.length > 0 && (
        <ul className="suggestions">
          {results.map((p) => (
            <li key={p.speciesId}>
              <button
                type="button"
                onClick={() => {
                  onSelect(p);
                  setQ('');
                }}
              >
                <Sprite p={p} size={28} /> {p.speciesName} <span className="muted small">#{p.dex}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

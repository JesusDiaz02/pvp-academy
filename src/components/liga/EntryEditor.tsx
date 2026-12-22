import { useState } from 'react';
import { entriesIssue, type Entry } from '../../lib/season';
import type { RosterPlayer } from '../../lib/seasonData';

/**
 * Resultados de un torneo o Checkpoint: inscritos y externos con su posición real en el evento.
 * Los externos aparecen en la lista pero no reciben puntos de la liga.
 */
export default function EntryEditor({
  entries,
  roster,
  onChange,
  disabled,
  pointsOf,
  allowMp,
}: {
  entries: Entry[];
  roster: RosterPlayer[];
  onChange: (e: Entry[]) => void;
  disabled?: boolean;
  /** Puntos de la liga que da una posición (para mostrarlos al lado). */
  pointsOf: (position: number) => number;
  /** Permite escribir los Match Points a mano (queda marcado y en el historial). */
  allowMp?: boolean;
}) {
  const [ext, setExt] = useState('');
  const [pick, setPick] = useState('');
  const used = new Set(entries.map((e) => e.uid).filter(Boolean));
  const available = roster.filter((p) => p.active && !used.has(p.uid));
  const issue = entriesIssue(entries);
  const nextPos = () => Math.max(0, ...entries.map((e) => (Number.isInteger(e.position) ? e.position : 0))) + 1;
  const set = (i: number, patch: Partial<Entry>) => onChange(entries.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const sorted = entries.map((e, i) => ({ e, i })).sort((a, b) => a.e.position - b.e.position);

  return (
    <div className="stack-sm">
      {entries.length === 0 && <p className="muted small">Todavía no hay resultados.</p>}
      {sorted.map(({ e, i }) => (
        <div key={i} className="entryline">
          <input type="number" min={1} step={1} className="pos-input" value={Number.isFinite(e.position) ? e.position : ''} disabled={disabled} onChange={(ev) => set(i, { position: ev.target.value === '' ? NaN : Number(ev.target.value) })} aria-label={`Posición de ${e.name}`} />
          <span className="entryname">
            {e.name} {!e.uid && <span className="pill">externo</span>}
          </span>
          <span className="small muted" title="Puntos de la liga por esta posición">
            {e.uid ? `${e.mpOverride ?? pointsOf(e.position)} pt${(e.mpOverride ?? pointsOf(e.position)) === 1 ? '' : 's'}` : 'sin puntos'}
          </span>
          {allowMp && e.uid && (
            <input
              type="number"
              min={0}
              max={3}
              step={1}
              className="mp-input"
              placeholder="MP"
              title="Match Points manuales (déjalo vacío para usar los de la posición)"
              value={e.mpOverride ?? ''}
              disabled={disabled}
              onChange={(ev) => set(i, { mpOverride: ev.target.value === '' ? undefined : Number(ev.target.value) })}
              aria-label={`Match Points manuales de ${e.name}`}
            />
          )}
          {!disabled && (
            <button type="button" className="btn ghost small" aria-label={`Quitar a ${e.name}`} onClick={() => onChange(entries.filter((_, j) => j !== i))}>
              ✕
            </button>
          )}
        </div>
      ))}
      {issue && <p className="error small">⚠️ {issue}</p>}
      {!disabled && (
        <div className="stack-sm">
          <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.4rem' }}>
            <select value={pick} onChange={(ev) => setPick(ev.target.value)} aria-label="Agregar inscrito" style={{ flex: 1 }}>
              <option value="">Agregar un inscrito…</option>
              {available.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {p.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn small"
              disabled={!pick}
              onClick={() => {
                const p = roster.find((x) => x.uid === pick)!;
                onChange([...entries, { uid: p.uid, name: p.name, position: nextPos() }]);
                setPick('');
              }}
            >
              Agregar
            </button>
          </div>
          <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.4rem' }}>
            <input value={ext} placeholder="Nombre de un participante externo" onChange={(ev) => setExt(ev.target.value)} aria-label="Nombre del participante externo" style={{ flex: 1 }} />
            <button
              type="button"
              className="btn ghost small"
              disabled={!ext.trim()}
              onClick={() => {
                onChange([...entries, { name: ext.trim(), position: nextPos() }]);
                setExt('');
              }}
            >
              + Externo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { saveChallenge, useChallenges, useRoster, type Challenge } from '../lib/seasonData';
import { Loading } from '../components/ui';

const STATUS_ES = { borrador: 'Borrador', abierto: 'Abierto', cerrado: 'Cerrado' };
const blank = (): Challenge => ({ id: crypto.randomUUID(), name: '', pokemon: [], conditions: '', status: 'abierto', participants: [], results: [], notes: '', createdAt: Date.now() });

/** Retos temáticos de Pokémon: prueba piloto de la temporada. No dan puntos ni cambian el máximo de 100. */
export default function LigaRetos() {
  const { isAdmin } = useAuth();
  const { data, error } = useChallenges();
  const [editing, setEditing] = useState<Challenge | null>(null);
  if (!data) return <Loading error={error} />;
  return (
    <div className="stack">
      <div className="row-between">
        <h2>Retos especiales</h2>
        <Link to="/liga" className="btn ghost small">
          ← Liga
        </Link>
      </div>
      <p className="card small warnbox">🧪 Prueba piloto: durante esta temporada los retos no otorgan puntos adicionales y no modifican el límite de 100 puntos de la clasificación.</p>
      {isAdmin && !editing && (
        <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(blank())}>
          + Nuevo reto
        </button>
      )}
      {editing && <Editor c={editing} onDone={() => setEditing(null)} />}
      {data.length === 0 && !editing && <p className="muted">Todavía no hay retos.</p>}
      {data.map((c) => (
        <section key={c.id} className="card stack-sm">
          <div className="row-between">
            <h3>{c.name}</h3>
            <span className={`pill exam-${c.status === 'abierto' ? 'abierto' : c.status === 'cerrado' ? 'cerrado' : 'borrador'}`}>{STATUS_ES[c.status]}</span>
          </div>
          {c.pokemon.length > 0 && (
            <p className="small">
              <strong>Pokémon:</strong> {c.pokemon.join(', ')}
            </p>
          )}
          {c.conditions && <p className="small" style={{ whiteSpace: 'pre-wrap' }}>{c.conditions}</p>}
          {c.participants.length > 0 && (
            <p className="small">
              <strong>Participantes:</strong> {c.participants.map((p) => p.name).join(', ')}
            </p>
          )}
          {c.results.length > 0 && (
            <ul className="changes small">
              {c.results.map((r, i) => (
                <li key={i}>
                  <strong>{r.name}</strong>: {r.result}
                  {r.notes && <span className="muted"> — {r.notes}</span>}
                </li>
              ))}
            </ul>
          )}
          {c.notes && <p className="muted small" style={{ whiteSpace: 'pre-wrap' }}>📝 {c.notes}</p>}
          {isAdmin && !editing && (
            <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setEditing(structuredClone(c))}>
              Editar
            </button>
          )}
        </section>
      ))}
    </div>
  );
}

function Editor({ c, onDone }: { c: Challenge; onDone: () => void }) {
  const { data: roster } = useRoster();
  const [d, setD] = useState<Challenge>(c);
  const [pk, setPk] = useState(c.pokemon.join(', '));
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const save = async () => {
    if (!d.name.trim()) return setMsg('⚠️ Ponle un nombre al reto.');
    setBusy(true);
    try {
      await saveChallenge({ ...d, name: d.name.trim(), pokemon: pk.split(',').map((x) => x.trim()).filter(Boolean) });
      onDone();
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
      setBusy(false);
    }
  };
  return (
    <section className="card stack-sm">
      <h3>{c.name ? 'Editar reto' : 'Nuevo reto'}</h3>
      <input value={d.name} placeholder="Nombre del reto (ej. Reto Eléctrico)" onChange={(e) => setD({ ...d, name: e.target.value })} aria-label="Nombre del reto" />
      <input value={pk} placeholder="Pokémon permitidos, separados por coma" onChange={(e) => setPk(e.target.value)} aria-label="Pokémon del reto" />
      <textarea rows={3} value={d.conditions} placeholder="Condiciones: liga, tipos, ataques, límites…" onChange={(e) => setD({ ...d, conditions: e.target.value })} aria-label="Condiciones del reto" />
      <select value={d.status} onChange={(e) => setD({ ...d, status: e.target.value as Challenge['status'] })} aria-label="Estado del reto">
        <option value="borrador">Borrador</option>
        <option value="abierto">Abierto</option>
        <option value="cerrado">Cerrado</option>
      </select>
      <strong className="small">Participantes</strong>
      {d.participants.map((p, i) => (
        <div key={i} className="row-between">
          <span className="small">{p.name}</span>
          <button className="btn ghost small" aria-label={`Quitar a ${p.name}`} onClick={() => setD({ ...d, participants: d.participants.filter((_, j) => j !== i), results: d.results.filter((r) => r.name !== p.name) })}>
            ✕
          </button>
        </div>
      ))}
      <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.4rem' }}>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Agregar participante" style={{ flex: 1 }}>
          <option value="">Agregar un inscrito…</option>
          {(roster ?? []).filter((p) => p.active && !d.participants.some((x) => x.uid === p.uid)).map((p) => (
            <option key={p.uid} value={p.uid}>
              {p.name}
            </option>
          ))}
        </select>
        <button
          className="btn small"
          disabled={!who}
          onClick={() => {
            const p = roster!.find((x) => x.uid === who)!;
            setD({ ...d, participants: [...d.participants, { uid: p.uid, name: p.name }] });
            setWho('');
          }}
        >
          Agregar
        </button>
      </div>
      <strong className="small">Resultados</strong>
      {d.participants.map((p) => {
        const r = d.results.find((x) => x.name === p.name) ?? { name: p.name, result: '', notes: '' };
        const set = (patch: Partial<typeof r>) => setD({ ...d, results: [...d.results.filter((x) => x.name !== p.name), { ...r, ...patch }] });
        return (
          <div key={p.name} className="row-between" style={{ gap: '.4rem' }}>
            <span className="small" style={{ minWidth: '5rem' }}>{p.name}</span>
            <input value={r.result} placeholder="Resultado" onChange={(e) => set({ result: e.target.value })} aria-label={`Resultado de ${p.name}`} style={{ flex: 1 }} />
            <input value={r.notes} placeholder="Observación" onChange={(e) => set({ notes: e.target.value })} aria-label={`Observación de ${p.name}`} style={{ flex: 1 }} />
          </div>
        );
      })}
      <textarea rows={2} value={d.notes} placeholder="Observaciones generales" onChange={(e) => setD({ ...d, notes: e.target.value })} aria-label="Observaciones del reto" />
      {msg && <p className="error small">{msg}</p>}
      <div className="row-between">
        <button className="btn" disabled={busy} onClick={save}>
          Guardar reto
        </button>
        <button className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

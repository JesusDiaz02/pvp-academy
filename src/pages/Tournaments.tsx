import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { leagueInfo, useDb } from '../lib/data';
import { firebaseEnabled } from '../lib/firebase';
import { createTournament, STATUS_ES, useTournaments } from '../lib/tournaments';
import { LeagueSelect, Loading } from '../components/ui';

export default function Tournaments() {
  const { data: db, error } = useDb();
  const { user, isAdmin } = useAuth();
  const { data: list, error: tErr } = useTournaments();
  const [creating, setCreating] = useState(false);

  if (!firebaseEnabled) return <p className="muted">Los torneos necesitan Firebase (no funcionan en modo local).</p>;
  if (!db) return <Loading error={error} />;

  return (
    <div className="stack">
      <div className="row-between">
        <h2>Torneos</h2>
        {isAdmin && !creating && (
          <button className="btn" onClick={() => setCreating(true)}>
            + Nuevo torneo
          </button>
        )}
      </div>
      {creating && user && <NewTournament onDone={() => setCreating(false)} uid={user.uid} />}
      {!list ? (
        <Loading error={tErr} />
      ) : list.length === 0 ? (
        <p className="muted">Todavía no hay torneos.{isAdmin ? ' Crea el primero.' : ' Cuando el coach cree uno, aparecerá aquí.'}</p>
      ) : (
        list.map((t) => (
          <Link key={t.id} to={`/torneos/${t.id}`} className="card teamcard">
            <div className="row-between">
              <strong>{t.name}</strong>
              <span className={`pill status-${t.status}`}>{STATUS_ES[t.status]}</span>
            </div>
            <span className="muted small">
              {leagueInfo(db, t.leagueId).title} · {new Date(t.createdAt).toLocaleDateString('es')}
            </span>
          </Link>
        ))
      )}
    </div>
  );
}

function NewTournament({ uid, onDone }: { uid: string; onDone: () => void }) {
  const { data: db } = useDb();
  const nav = useNavigate();
  const [name, setName] = useState('');
  const [leagueId, setLeagueId] = useState('all-1500');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  if (!db) return null;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const id = await createTournament({ name: name.trim(), leagueId, notes: notes.trim() || undefined, createdBy: uid });
      nav(`/torneos/${id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <form className="card stack-sm" onSubmit={submit}>
      <h3>Nuevo torneo</h3>
      <input required placeholder="Nombre (ej. Torneo de diciembre)" value={name} onChange={(e) => setName(e.target.value)} />
      <LeagueSelect db={db} value={leagueId} onChange={setLeagueId} />
      <textarea rows={2} placeholder="Notas: fechas, reglas, dónde se juegan las rondas…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <p className="muted small">
        Como en Play! Pokémon: cada alumno inscribe un equipo de 3 a 6 Pokémon de esta liga que cumpla el reglamento (sin prohibidos, sin repetir número de Pokédex,
        máximo un mejor compañero) y en cada partida elige 3. Los encuentros son al mejor de 3 (finales al mejor de 5). Los torneos oficiales usan la Liga Super; los
        equipos se revelan a los participantes cuando inicies el torneo.
      </p>
      {err && <p className="error small">{err}</p>}
      <div className="row-between">
        <button className="btn" disabled={busy || !name.trim()}>
          Crear
        </button>
        <button type="button" className="btn ghost" onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

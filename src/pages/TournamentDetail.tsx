import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { leagueInfo, useDb, type Db } from '../lib/data';
import { useAllTeams } from '../lib/teams';
import {
  addMatch,
  deleteMatch,
  deleteTournament,
  register,
  reportResult,
  setStatus,
  standings,
  STATUS_ES,
  useEntries,
  useMatches,
  usePlayers,
  useTournament,
  withdraw,
  type Entry,
  type Match,
  type Player,
  type Tournament,
} from '../lib/tournaments';
import type { TeamMember } from '../lib/types';
import { Loading, MoveName, Sprite } from '../components/ui';
import CopyCode from '../components/CopyCode';
import Raffle from '../components/Raffle';
import { teamIssues, TEAM_MAX, TEAM_MIN } from '../lib/playrules';

export default function TournamentDetail() {
  const { tid = '' } = useParams();
  const { data: db, error } = useDb();
  const { user, isAdmin } = useAuth();
  const { data: t, error: tErr } = useTournament(tid);
  const { data: players } = usePlayers(tid);
  const { data: matches } = useMatches(tid);
  const amPlayer = !!user && !!players?.some((p) => p.uid === user.uid);
  const seeAll = isAdmin || (!!t && t.status !== 'inscripcion' && amPlayer);
  const { data: entries } = useEntries(tid, user?.uid, seeAll);

  if (!db || t === null) return <Loading error={error ?? tErr} />;
  if (!t) return <p>Ese torneo no existe.</p>;
  const myEntry = entries?.find((e) => e.uid === user?.uid);

  return (
    <div className="stack">
      <Link to="/torneos" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← Torneos
      </Link>
      <section className="card stack-sm">
        <div className="row-between">
          <h2>{t.name}</h2>
          <span className={`pill status-${t.status}`}>{STATUS_ES[t.status]}</span>
        </div>
        <span className="muted small">
          {leagueInfo(db, t.leagueId).title} · equipos de {TEAM_MIN} a {TEAM_MAX} · al mejor de 3 · {players?.length ?? 0} inscritos
        </span>
        {t.notes && <p className="small coach-text">{t.notes}</p>}
        {isAdmin && <CoachControls t={t} />}
      </section>

      {user && t.status === 'inscripcion' && <MyRegistration t={t} uid={user.uid} name={user.name} code={user.trainerCode} entry={myEntry} db={db} />}
      {user && t.status !== 'inscripcion' && myEntry && !seeAll && <TeamCard db={db} title="Tu equipo inscrito" entry={myEntry} />}

      <Participants t={t} db={db} players={players ?? []} entries={entries ?? []} seeAll={seeAll} isAdmin={isAdmin} />
      <Matches t={t} players={players ?? []} matches={matches ?? []} uid={user?.uid} isAdmin={isAdmin} />
      {matches && matches.some((m) => m.winner) && <Standings players={players ?? []} matches={matches} />}
      <Raffle t={t} players={players ?? []} isAdmin={isAdmin} />
    </div>
  );
}

function CoachControls({ t }: { t: Tournament }) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const run = (msg: string | null, fn: () => Promise<unknown>) => async () => {
    if (msg && !confirm(msg)) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="row-between coachbar">
      {t.status === 'inscripcion' && (
        <button className="btn small" disabled={busy} onClick={run('¿Iniciar el torneo? Se cierra la inscripción y los participantes verán los equipos de todos.', () => setStatus(t.id, 'en_curso'))}>
          ▶ Iniciar torneo
        </button>
      )}
      {t.status === 'en_curso' && (
        <>
          <button className="btn small" disabled={busy} onClick={run('¿Terminar el torneo? Los jugadores ya no podrán reportar resultados.', () => setStatus(t.id, 'terminado'))}>
            🏁 Terminar
          </button>
          <button className="btn ghost small" disabled={busy} onClick={run('¿Volver a abrir la inscripción? Los equipos de los demás se vuelven a ocultar.', () => setStatus(t.id, 'inscripcion'))}>
            Reabrir inscripción
          </button>
        </>
      )}
      {t.status === 'terminado' && (
        <button className="btn ghost small" disabled={busy} onClick={run(null, () => setStatus(t.id, 'en_curso'))}>
          Volver a "en curso"
        </button>
      )}
      <button
        className="btn danger small"
        disabled={busy}
        onClick={run(`¿Borrar "${t.name}" con sus inscripciones y combates? No se puede deshacer.`, async () => {
          await deleteTournament(t.id);
          nav('/torneos');
        })}
      >
        Borrar
      </button>
    </div>
  );
}

function MyRegistration({ t, uid, name, code, entry, db }: { t: Tournament; uid: string; name: string; code?: string; entry?: Entry; db: Db }) {
  const { teams } = useAllTeams();
  const mine = (teams ?? []).filter((x) => x.ownerId === uid);
  // Elegible = liga del torneo + reglamento de Play! Pokémon (3 a 6, prohibidos, Pokédex repetida, mejor compañero)
  const legal = (x: (typeof mine)[number]) => x.leagueId === t.leagueId && teamIssues(db, x.members, { checkSize: true }).length === 0;
  const eligible = mine.filter(legal);
  const [pick, setPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const source = entry && mine.find((x) => x.id === entry.teamId);
  const outdated = !!source && source.updatedAt > entry!.at;

  const doRegister = async (teamId: string) => {
    const team = mine.find((x) => x.id === teamId);
    if (!team) return;
    setBusy(true);
    try {
      await register(t.id, uid, name, team, code);
      setChanging(false);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (entry && !changing) {
    return (
      <TeamCard db={db} title="Tu equipo inscrito" entry={entry}>
        {outdated && (
          <p className="small warnbox">
            Editaste "{source!.name}" después de inscribirlo. Lo inscrito es la versión anterior.{' '}
            {legal(source!) && (
              <button className="btn small" disabled={busy} onClick={() => doRegister(source!.id)}>
                Actualizar inscripción
              </button>
            )}
          </p>
        )}
        <div className="row-between">
          <button className="btn ghost small" onClick={() => setChanging(true)}>
            Cambiar equipo
          </button>
          <button
            className="btn danger small"
            disabled={busy}
            onClick={async () => {
              if (confirm('¿Retirarte del torneo?')) await withdraw(t.id, uid);
            }}
          >
            Retirarme
          </button>
        </div>
      </TeamCard>
    );
  }

  return (
    <section className="card stack-sm">
      <h3>{entry ? 'Cambiar equipo inscrito' : 'Inscríbete'}</h3>
      {!teams ? (
        <Loading />
      ) : eligible.length === 0 ? (
        <p className="small">
          Necesitas un equipo de {TEAM_MIN} a {TEAM_MAX} Pokémon en <strong>{leagueInfo(db, t.leagueId).title}</strong> que cumpla el reglamento.{' '}
          <Link to="/equipos/nuevo">Crear equipo →</Link>
          {mine.some((x) => x.leagueId === t.leagueId) && <span className="muted"> (tienes equipos de esta liga, pero no cumplen: ábrelos para ver qué les falta)</span>}
        </p>
      ) : (
        <>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Elige uno de tus equipos…</option>
            {eligible.map((x) => (
              <option key={x.id} value={x.id}>
                {x.name}
              </option>
            ))}
          </select>
          <p className="muted small">Se inscribe una copia: si editas el equipo después, puedes actualizar la inscripción mientras esté abierta.</p>
          <div className="row-between">
            <button className="btn" disabled={!pick || busy} onClick={() => doRegister(pick)}>
              {entry ? 'Inscribir este' : 'Inscribirme'}
            </button>
            {entry && (
              <button className="btn ghost small" onClick={() => setChanging(false)}>
                Cancelar
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function TeamCard({ db, title, entry, children }: { db: Db; title: string; entry: Entry; children?: React.ReactNode }) {
  return (
    <section className="card stack-sm">
      <h3>{title}</h3>
      <span className="muted small">{entry.teamName}</span>
      <TeamList db={db} members={entry.members} />
      {children}
    </section>
  );
}

function TeamList({ db, members }: { db: Db; members: TeamMember[] }) {
  return (
    <div className="entrylist">
      {members.map((m, i) => {
        const p = db.byId.get(m.speciesId);
        if (!p) return null;
        const elite = new Set(p.eliteMoves ?? []);
        return (
          <div key={i} className="entrymon">
            <Sprite p={p} size={40} />
            <div>
              <strong className="small">{p.speciesName}</strong>
              <div className="small">
                <MoveName m={db.moveById.get(m.fast)} elite={elite.has(m.fast)} />
                {m.charged.filter(Boolean).map((c) => (
                  <span key={c}>
                    {' · '}
                    <MoveName m={db.moveById.get(c!)} elite={elite.has(c!)} />
                  </span>
                ))}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Participants({ t, db, players, entries, seeAll, isAdmin }: { t: Tournament; db: Db; players: Player[]; entries: Entry[]; seeAll: boolean; isAdmin: boolean }) {
  const byUid = new Map(entries.map((e) => [e.uid, e]));
  return (
    <section className="card stack-sm">
      <h3>Participantes ({players.length})</h3>
      {!seeAll && (
        <p className="muted small">
          {t.status === 'inscripcion' ? 'Los equipos se revelan a los participantes cuando el coach inicie el torneo.' : 'Solo los participantes ven los equipos inscritos.'}
        </p>
      )}
      {players.length === 0 && <p className="muted small">Nadie se ha inscrito todavía.</p>}
      {[...players]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const e = byUid.get(p.uid);
          return (
            <details key={p.uid} className="participant" open={false}>
              <summary>
                <strong>{p.name}</strong>
                {e && seeAll && (
                  <span className="teamsprites inline">
                    {e.members.map((m, i) => {
                      const pk = db.byId.get(m.speciesId);
                      return pk ? <Sprite key={i} p={pk} size={28} /> : null;
                    })}
                  </span>
                )}
              </summary>
              {e && seeAll ? (
                <>
                  {isAdmin && teamIssues(db, e.members, { checkSize: true }).length > 0 && (
                    <ul className="changes small warnbox">
                      {teamIssues(db, e.members, { checkSize: true }).map((x) => (
                        <li key={x}>⚠️ {x}</li>
                      ))}
                    </ul>
                  )}
                  <p className="small">
                    Código de entrenador: <CopyCode code={e.trainerCode} />
                  </p>
                  <TeamList db={db} members={e.members} />
                </>
              ) : (
                <p className="muted small">Equipo oculto.</p>
              )}
              {isAdmin && (
                <button
                  className="btn danger small"
                  onClick={async () => {
                    if (confirm(`¿Sacar a ${p.name} del torneo?`)) await withdraw(t.id, p.uid);
                  }}
                >
                  Sacar del torneo
                </button>
              )}
            </details>
          );
        })}
    </section>
  );
}

function Matches({ t, players, matches, uid, isAdmin }: { t: Tournament; players: Player[]; matches: Match[]; uid?: string; isAdmin: boolean }) {
  const rounds = [...new Set(matches.map((m) => m.round))].sort((a, b) => a - b);
  if (!isAdmin && matches.length === 0) return null;
  return (
    <section className="card stack-sm">
      <h3>Combates</h3>
      {matches.length === 0 && <p className="muted small">Todavía no hay combates. Agrégalos a medida que se arman las rondas.</p>}
      {rounds.map((r) => (
        <div key={r} className="stack-sm">
          <h4>Ronda {r}</h4>
          {matches
            .filter((m) => m.round === r)
            .map((m) => (
              <MatchRow key={m.id} t={t} m={m} uid={uid} isAdmin={isAdmin} />
            ))}
        </div>
      ))}
      {isAdmin && t.status !== 'terminado' && <AddMatch t={t} players={players} nextRound={rounds.at(-1) ?? 1} />}
    </section>
  );
}

function MatchRow({ t, m, uid, isAdmin }: { t: Tournament; m: Match; uid?: string; isAdmin: boolean }) {
  const [score, setScore] = useState(m.score || '2-0');
  const [busy, setBusy] = useState(false);
  const canReport = isAdmin || (t.status === 'en_curso' && !!uid && (uid === m.a || uid === m.b));
  const send = async (winner: string | null) => {
    if (!uid) return;
    setBusy(true);
    try {
      await reportResult(t.id, m.id, uid, winner, score);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const side = (id: string, name: string) => (
    <span className={`side ${m.winner === id ? 'won' : m.winner ? 'lost' : ''}`}>
      {m.winner === id && '🏆 '}
      {name}
    </span>
  );
  return (
    <div className="match">
      <div className="match-main">
        {side(m.a, m.aName)}
        {/* El marcador se guarda desde el ganador ("2-1"); se muestra en el orden A-B */}
        <span className="vs">{m.winner && m.score ? (m.winner === m.a ? m.score : m.score.split('-').reverse().join('-')) : 'vs'}</span>
        {side(m.b, m.bName)}
      </div>
      {canReport && (
        <div className="match-actions">
          {!m.winner ? (
            <>
              <select value={score} onChange={(e) => setScore(e.target.value)} aria-label="Marcador">
                <optgroup label="Al mejor de 3">
                  <option value="2-0">2-0</option>
                  <option value="2-1">2-1</option>
                </optgroup>
                <optgroup label="Al mejor de 5 (finales)">
                  <option value="3-0">3-0</option>
                  <option value="3-1">3-1</option>
                  <option value="3-2">3-2</option>
                </optgroup>
                <option value="">sin marcador</option>
              </select>
              <button className="btn small" disabled={busy} onClick={() => send(m.a)}>
                Ganó {m.aName.split(' ')[0]}
              </button>
              <button className="btn small" disabled={busy} onClick={() => send(m.b)}>
                Ganó {m.bName.split(' ')[0]}
              </button>
            </>
          ) : isAdmin ? (
            <button className="btn ghost small" disabled={busy} onClick={() => send(null)}>
              Corregir resultado
            </button>
          ) : (
            <span className="muted small">Resultado registrado. Si hay un error, avísale al coach.</span>
          )}
          {isAdmin && (
            <button
              className="btn ghost small"
              aria-label="Borrar combate"
              onClick={async () => {
                if (confirm(`¿Borrar el combate ${m.aName} vs ${m.bName}?`)) await deleteMatch(t.id, m.id);
              }}
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function AddMatch({ t, players, nextRound }: { t: Tournament; players: Player[]; nextRound: number }) {
  const [round, setRound] = useState(nextRound);
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const sorted = [...players].sort((x, y) => x.name.localeCompare(y.name));
  const name = (id: string) => players.find((p) => p.uid === id)?.name ?? '?';
  if (players.length < 2) return <p className="muted small">Se necesitan al menos 2 inscritos para armar combates.</p>;
  return (
    <form
      className="addmatch"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        try {
          await addMatch(t.id, { round, a, b, aName: name(a), bName: name(b) });
          setA('');
          setB('');
        } finally {
          setBusy(false);
        }
      }}
    >
      <strong className="small">Agregar combate</strong>
      <label className="small">
        Ronda <input type="number" min={1} value={round} onChange={(e) => setRound(Math.max(1, Number(e.target.value)))} />
      </label>
      <select value={a} onChange={(e) => setA(e.target.value)} required>
        <option value="">Jugador A…</option>
        {sorted.map((p) => (
          <option key={p.uid} value={p.uid} disabled={p.uid === b}>
            {p.name}
          </option>
        ))}
      </select>
      <select value={b} onChange={(e) => setB(e.target.value)} required>
        <option value="">Jugador B…</option>
        {sorted.map((p) => (
          <option key={p.uid} value={p.uid} disabled={p.uid === a}>
            {p.name}
          </option>
        ))}
      </select>
      <button className="btn small" disabled={busy || !a || !b || a === b}>
        Agregar
      </button>
    </form>
  );
}

function Standings({ players, matches }: { players: Player[]; matches: Match[] }) {
  const rows = standings(players, matches);
  const hasGames = rows.some((r) => r.gf || r.ga);
  return (
    <section className="card">
      <h3>Tabla</h3>
      <table className="mtable standings">
        <thead>
          <tr>
            <th>#</th>
            <th>Jugador</th>
            <th>G</th>
            <th>P</th>
            {hasGames && <th title="Juegos ganados-perdidos">Juegos</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.uid}>
              <td>{i + 1}</td>
              <td>{r.name}</td>
              <td className="pos">{r.w}</td>
              <td className="neg">{r.l}</td>
              {hasGames && (
                <td className="small">
                  {r.gf}-{r.ga}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

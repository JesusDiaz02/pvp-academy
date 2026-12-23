import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { leagueInfo, useDb, type Db } from '../lib/data';
import { useAllTeams } from '../lib/teams';
import {
  addMatch,
  deleteTournament,
  register,
  setStatus,
  normalizeMatches,
  setByePlaceholder,
  startSwiss,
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
import MatchRow from '../components/MatchRow';
import SwissTournament from '../components/SwissTournament';
import StandingsTable from '../components/StandingsTable';
import { swissStandings } from '../lib/swiss';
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
        {t.format === 'suizo' && <span className="pill" style={{ alignSelf: 'flex-start' }}>Formato suizo</span>}
        {isAdmin && <CoachControls t={t} players={players?.length ?? 0} hasMatches={(matches?.length ?? 0) > 0} />}
      </section>

      {user && t.status === 'inscripcion' && <MyRegistration t={t} uid={user.uid} name={user.name} code={user.trainerCode} entry={myEntry} db={db} />}
      {user && t.status !== 'inscripcion' && myEntry && !seeAll && <TeamCard db={db} title="Tu equipo inscrito" entry={myEntry} />}

      {t.format === 'suizo' && t.status !== 'inscripcion' && <SwissTournament t={t} players={players ?? []} matches={matches ?? []} entries={entries ?? []} uid={user?.uid} isAdmin={isAdmin} />}
      <Participants t={t} db={db} players={players ?? []} entries={entries ?? []} seeAll={seeAll} isAdmin={isAdmin} />
      {t.format === 'suizo' ? (
        t.status === 'inscripcion' && <SwissTournament t={t} players={players ?? []} matches={matches ?? []} entries={entries ?? []} uid={user?.uid} isAdmin={isAdmin} />
      ) : (
        <>
          <Matches t={t} players={(players ?? []).filter((p) => p.uid !== t.byeUid)} matches={normalizeMatches(t, matches ?? [])} uid={user?.uid} isAdmin={isAdmin} />
          {matches && matches.some((m) => m.winner) && <ManualStandings t={t} players={players ?? []} matches={matches} />}
        </>
      )}
      <Raffle t={t} players={players ?? []} isAdmin={isAdmin} />
    </div>
  );
}

function CoachControls({ t, players, hasMatches }: { t: Tournament; players: number; hasMatches: boolean }) {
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
        <button
          className="btn small"
          disabled={busy || (t.format === 'suizo' && players < 2)}
          title={t.format === 'suizo' && players < 2 ? 'Se necesitan al menos 2 inscritos' : undefined}
          onClick={run('¿Iniciar el torneo? Se cierra la inscripción y los participantes verán los equipos de todos.', () => (t.format === 'suizo' ? startSwiss(t.id, players) : setStatus(t.id, 'en_curso')))}
        >
          ▶ Iniciar torneo
        </button>
      )}
      {t.status === 'en_curso' && (
        <>
          <button className="btn small" disabled={busy} onClick={run('¿Terminar el torneo? Los jugadores ya no podrán reportar resultados.', () => setStatus(t.id, 'terminado'))}>
            🏁 Terminar
          </button>
          {!hasMatches && (
            <button className="btn ghost small" disabled={busy} onClick={run('¿Volver a abrir la inscripción? Los equipos de los demás se vuelven a ocultar.', () => setStatus(t.id, 'inscripcion'))}>
              Reabrir inscripción
            </button>
          )}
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
                {t.byeUid === p.uid && <span className="pill">relleno del pase</span>}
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
              {isAdmin && t.format !== 'suizo' && (
                <button
                  className="btn ghost small"
                  title="Si usaste a este participante de relleno para el pase, sus combates cuentan como pases y no sale en la tabla"
                  onClick={() => setByePlaceholder(t.id, t.byeUid === p.uid ? null : p.uid)}
                >
                  {t.byeUid === p.uid ? 'Ya no es el relleno del pase' : 'Es el relleno del pase'}
                </button>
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

/** Valor del selector para un pase automático (el jugador gana la ronda sin rival). */
const BYE = '__pase__';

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
          if (b === BYE) await addMatch(t.id, { round, a, b: '', aName: name(a), bName: 'Pase', bye: true });
          else await addMatch(t.id, { round, a, b, aName: name(a), bName: name(b) });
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
        <option value={BYE}>🛋️ Pase automático (sin rival)</option>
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

/** Clasificación del torneo manual con los desempates del programa oficial (no por diferencia de juegos). */
function ManualStandings({ t, players, matches }: { t: Tournament; players: Player[]; matches: Match[] }) {
  const norm = normalizeMatches(t, matches);
  const names: Record<string, string> = {};
  for (const m of matches) {
    names[m.a] = m.aName;
    if (m.b) names[m.b] = m.bName;
  }
  const rows = swissStandings(
    players.filter((p) => p.uid !== t.byeUid).map((p) => ({ uid: p.uid, name: p.name })),
    norm.map((m) => ({ round: m.round, a: m.a, b: m.b, winner: m.winner, score: m.score, bye: m.bye })),
    names,
  );
  return <StandingsTable rows={rows} />;
}

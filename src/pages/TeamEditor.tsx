import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { leagueInfo, loadRankings, useDb, useRankings } from '../lib/data';
import { useAuth } from '../lib/auth';
import { deleteTeam, newTeamId, saveCoachNotes, saveTeam, useAllTeams } from '../lib/teams';
import { teamDefense, teamOffense, TYPE_ES } from '../lib/typechart';
import type { Team, TeamMember } from '../lib/types';
import { LeagueSelect, Loading, PokeSearch, Sprite, TypeBadge } from '../components/ui';
import { RULES_SOURCES, teamIssues, TEAM_MIN } from '../lib/playrules';
import { useMoveLabel } from '../lib/prefs';
import TeamSuggestions from '../components/TeamSuggestions';

const MAX_MEMBERS = 6; // máximo de Play! Pokémon (mínimo 3 para torneos)

export default function TeamEditor() {
  const { teamId = 'nuevo' } = useParams();
  const nav = useNavigate();
  const { data: db, error } = useDb();
  const { user, isAdmin } = useAuth();
  const { teams } = useAllTeams();
  const label = useMoveLabel();
  const [team, setTeam] = useState<Team | null>(null);
  /** Copia de lo último guardado, para saber si hay cambios pendientes. */
  const [savedJson, setSavedJson] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const loadedFor = useRef<string | null>(null);

  // Carga el equipo UNA vez por ruta. Antes se recargaba con cada cambio en la
  // colección (p. ej. otro alumno guardando) y borraba lo que estabas editando.
  useEffect(() => {
    if (!user || loadedFor.current === teamId) return;
    if (teamId === 'nuevo') {
      const t: Team = { id: newTeamId(), ownerId: user.uid, ownerName: user.name, name: 'Mi equipo', leagueId: 'all-1500', members: [], notes: '', updatedAt: 0 };
      setTeam(t);
      setSavedJson(JSON.stringify(t));
    } else if (teams) {
      // Recién guardado (de "nuevo" a su id): ya está en pantalla, no lo reemplaces.
      if (team?.id !== teamId) {
        const t = teams.find((x) => x.id === teamId) ?? null;
        setTeam(t);
        setSavedJson(t ? JSON.stringify(t) : '');
      }
    } else return;
    loadedFor.current = teamId;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId, teams, user]);

  const dirty = !!team && JSON.stringify(team) !== savedJson;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const { data: rankings } = useRankings(team?.leagueId ?? 'all-1500');
  const allowed = useMemo(() => (rankings ? new Set(rankings.map((r) => r.speciesId)) : undefined), [rankings]);

  if (!db) return <Loading error={error} />;
  if (!team) return teams && teamId !== 'nuevo' ? <p>Ese equipo no existe.</p> : <Loading />;

  const isOwner = team.ownerId === user?.uid;
  const canEdit = isOwner || isAdmin;
  /** Versión en vivo (para ver el comentario del coach apenas se guarda). */
  const live = teams?.find((t) => t.id === team.id);
  const goBack = () => {
    if (dirty && !confirm('Tienes cambios sin guardar. ¿Salir sin guardar?')) return;
    nav('/equipos');
  };
  const update = (patch: Partial<Team>) => setTeam({ ...team, ...patch });
  const setMember = (i: number, m: TeamMember) => update({ members: team.members.map((x, j) => (j === i ? m : x)) });

  const addMember = async (speciesId: string) => {
    const p = db.byId.get(speciesId)!;
    // Usa el moveset recomendado de la liga si existe
    const rk = (await loadRankings(team.leagueId).catch(() => [])).find((r) => r.speciesId === speciesId);
    const [fast, c1, c2] = rk?.moveset ?? [p.fastMoves[0], p.chargedMoves[0], p.chargedMoves[1]];
    update({ members: [...team.members, { speciesId, fast, charged: [c1, c2] }] });
  };

  const members = team.members.map((m) => ({ m, p: db.byId.get(m.speciesId)!, rk: rankings?.find((r) => r.speciesId === m.speciesId) })).filter((x) => x.p);
  const defense = teamDefense(members.map((x) => x.p.types));
  const moveTypes = members.flatMap((x) => [x.m.fast, ...x.m.charged].filter(Boolean).map((id) => db.moveById.get(id!)?.type).filter(Boolean) as string[]);
  const offense = teamOffense(moveTypes);
  const threats = rankings && members.length ? findThreats(rankings, members.map((x) => x.m.speciesId)) : [];

  const onSave = async () => {
    setSaving(true);
    setMsg('');
    try {
      await saveTeam(team);
      setSavedJson(JSON.stringify(team));
      setMsg('✅ Guardado');
      if (teamId === 'nuevo') nav(`/equipos/${team.id}`, { replace: true });
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async () => {
    if (!confirm(`¿Borrar "${team.name}"?`)) return;
    await deleteTeam(team.id);
    setSavedJson(JSON.stringify(team));
    nav('/equipos');
  };

  const onDuplicate = () => {
    if (!user) return;
    const { coachNotes: _n, coachName: _c, coachAt: _a, ...rest } = team;
    const copy: Team = { ...rest, id: newTeamId(), ownerId: user.uid, ownerName: user.name, name: `${team.name} (copia)` };
    setTeam(copy);
    saveTeam(copy).then(() => {
      setSavedJson(JSON.stringify(copy));
      nav(`/equipos/${copy.id}`);
    });
  };

  return (
    <div className="stack">
      <div className="row-between">
        <button className="btn ghost small" onClick={goBack}>
          ← Equipos
        </button>
        {dirty && <span className="pill warn">Sin guardar</span>}
      </div>
      <section className="card stack-sm">
        <input className="title-input" value={team.name} disabled={!canEdit} onChange={(e) => update({ name: e.target.value })} />
        <LeagueSelect db={db} value={team.leagueId} onChange={(leagueId) => canEdit && update({ leagueId })} />
        {leagueInfo(db, team.leagueId).retired && (
          <p className="small warnbox">
            🏁 <strong>{leagueInfo(db, team.leagueId).title}</strong> ya terminó. El equipo se conserva tal cual; si lo quieres usar en otra liga, cámbiala arriba.
          </p>
        )}
        {!isOwner && (
          <p className="muted small">
            Equipo de {team.ownerName}
            {canEdit ? ' · lo estás editando como coach' : ' (solo lectura)'}.
          </p>
        )}
      </section>

      {members.map(({ m, p, rk }, i) => {
        const elite = new Set(p.eliteMoves ?? []);
        const opt = (id: string) => (
          <option key={id} value={id}>
            {label(db.moveById.get(id), id)}
            {elite.has(id) ? ' ★' : ''}
          </option>
        );
        return (
          <section key={i} className="card member">
            <div className="row-between">
              <div className="member-head">
                <Sprite p={p} size={48} />
                <div>
                  <strong>{p.speciesName}</strong> {rk && <span className="pill">#{rk.rank}</span>}
                  <div>{p.types.map((t) => <TypeBadge key={t} type={t} />)}</div>
                </div>
              </div>
              {canEdit && (
                <button className="btn ghost small" onClick={() => update({ members: team.members.filter((_, j) => j !== i) })}>
                  ✕
                </button>
              )}
            </div>
            <div className="moveselects">
              <select value={m.fast} disabled={!canEdit} onChange={(e) => setMember(i, { ...m, fast: e.target.value })}>
                {p.fastMoves.map(opt)}
              </select>
              <select value={m.charged[0]} disabled={!canEdit} onChange={(e) => setMember(i, { ...m, charged: [e.target.value, m.charged[1]] })}>
                {p.chargedMoves.map(opt)}
              </select>
              <select value={m.charged[1] ?? ''} disabled={!canEdit} onChange={(e) => setMember(i, { ...m, charged: [m.charged[0], e.target.value || undefined] })}>
                <option value="">— sin 2º cargado —</option>
                {p.chargedMoves.map(opt)}
              </select>
            </div>
            <label className="check small">
              <input
                type="checkbox"
                checked={!!m.buddy}
                disabled={!canEdit}
                onChange={(e) => update({ members: team.members.map((x, j) => (j === i ? { ...x, buddy: e.target.checked || undefined } : x)) })}
              />
              Mejor compañero (+1 nivel)
            </label>
          </section>
        );
      })}

      {canEdit && team.members.length < MAX_MEMBERS && (
        <section className="card">
          <PokeSearch db={db} allowed={allowed} onSelect={(p) => addMember(p.speciesId)} placeholder={`Agregar Pokémon (${team.members.length}/${MAX_MEMBERS})…`} />
          <p className="muted small">Solo aparecen Pokémon elegibles en esta liga/copa.</p>
        </section>
      )}

      {canEdit && team.members.length < MAX_MEMBERS && <TeamSuggestions db={db} rankings={rankings} members={team.members} onAdd={addMember} />}

      {members.length > 0 && <RulesCheck issues={teamIssues(db, team.members)} size={team.members.length} />}

      {members.length > 0 && (
        <section className="card">
          <h3>Análisis del equipo</h3>
          <h4>Defensa (cuántos son débiles / resisten)</h4>
          <div className="coverage">
            {defense.map((d) => (
              <div key={d.type} className={`cov ${d.weak >= 2 && d.resist === 0 ? 'bad' : d.resist > d.weak ? 'good' : ''}`}>
                <TypeBadge type={d.type} />
                <span className="small">
                  {d.weak > 0 && <span className="neg">-{d.weak}</span>} {d.resist > 0 && <span className="pos">+{d.resist}</span>}
                </span>
              </div>
            ))}
          </div>
          <h4>Cobertura ofensiva</h4>
          <p className="small">
            <span className="muted">Sin ataque súper eficaz contra: </span>
            {offense.filter((o) => !o.covered).map((o) => TYPE_ES[o.type]).join(', ') || 'ninguno 🎉'}
          </p>
          {threats.length > 0 && (
            <>
              <h4>Amenazas del meta</h4>
              <p className="small muted">Pokémon top de la liga que aparecen como "counter" de 2 o más miembros:</p>
              <div className="teamsprites">
                {threats.map((id) => {
                  const p = db.byId.get(id);
                  return p ? (
                    <span key={id} className="threat">
                      <Sprite p={p} size={36} />
                      <span className="small">{p.speciesName}</span>
                    </span>
                  ) : null;
                })}
              </div>
            </>
          )}
        </section>
      )}

      <section className="card">
        <h4>Notas</h4>
        <textarea rows={3} value={team.notes ?? ''} disabled={!canEdit} onChange={(e) => update({ notes: e.target.value })} placeholder="Plan de juego, lead, intercambios…" />
      </section>

      <CoachNotes teamId={team.id} live={live} isAdmin={isAdmin} coachName={user?.name ?? 'Coach'} />

      <div className="row-between">
        {canEdit ? (
          <>
            <button className="btn" disabled={saving} onClick={onSave}>
              {saving ? 'Guardando…' : 'Guardar'}
            </button>
            {teamId !== 'nuevo' && (
              <button className="btn danger" onClick={onDelete}>
                Borrar
              </button>
            )}
          </>
        ) : null}
        {!isOwner && (
          <button className="btn ghost" onClick={onDuplicate}>
            Duplicar a mis equipos
          </button>
        )}
        {msg && <span className="small">{msg}</span>}
      </div>
    </div>
  );
}

/** Validación contra el reglamento de Play! Pokémon (prohibidos, Pokédex repetida, mejor compañero). */
function RulesCheck({ issues, size }: { issues: string[]; size: number }) {
  return (
    <section className={`card stack-sm ${issues.length ? 'rules-bad' : 'rules-ok'}`}>
      <h4>{issues.length ? '⚠️ No cumple el reglamento de Play! Pokémon' : '✅ Cumple el reglamento de Play! Pokémon'}</h4>
      {issues.length > 0 && (
        <ul className="changes small">
          {issues.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {size < TEAM_MIN && <p className="muted small">Para inscribirlo en un torneo necesita al menos {TEAM_MIN} Pokémon.</p>}
      <p className="muted small">
        Según el <a href={RULES_SOURCES.handbook} target="_blank" rel="noreferrer">manual de torneos de Pokémon GO</a> y la{' '}
        <a href={RULES_SOURCES.banList} target="_blank" rel="noreferrer">lista de Pokémon que no pueden combatir</a> (revisada el {RULES_SOURCES.checkedAt}).
      </p>
    </section>
  );
}

/** Comentario del coach: lo ven todos, solo el admin lo escribe. Se guarda aparte del equipo. */
function CoachNotes({ teamId, live, isAdmin, coachName }: { teamId: string; live?: Team; isAdmin: boolean; coachName: string }) {
  const current = live?.coachNotes ?? '';
  const [text, setText] = useState(current);
  const [state, setState] = useState('');
  useEffect(() => setText(current), [current]);

  if (!isAdmin && !current) return null;
  if (!live && isAdmin) {
    return (
      <section className="card coach">
        <h4>💬 Comentario del coach</h4>
        <p className="muted small">Guarda el equipo primero para poder comentarlo.</p>
      </section>
    );
  }
  const save = async () => {
    setState('Guardando…');
    try {
      await saveCoachNotes(teamId, text.trim(), coachName);
      setState('✅ Comentario guardado');
    } catch (e) {
      setState(`⚠️ ${(e as Error).message}`);
    }
  };
  return (
    <section className="card coach stack-sm">
      <h4>💬 Comentario del coach</h4>
      {isAdmin ? (
        <>
          <textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Qué cambiarías, a quién le teme, cómo jugarlo…" />
          <div className="row-between">
            <button className="btn small" disabled={text.trim() === current} onClick={save}>
              Guardar comentario
            </button>
            {state && <span className="small">{state}</span>}
          </div>
        </>
      ) : (
        <p className="coach-text">{current}</p>
      )}
      {current && live?.coachAt && (
        <span className="muted small">
          — {live.coachName ?? 'Coach'}, {new Date(live.coachAt).toLocaleDateString('es')}
        </span>
      )}
    </section>
  );
}

/** Pokémon top 100 que vencen a 2+ miembros del equipo según los counters de PvPoke. */
function findThreats(rankings: { speciesId: string; counters?: string[] }[], team: string[]) {
  const count = new Map<string, number>();
  for (const r of rankings) {
    if (!team.includes(r.speciesId)) continue;
    for (const c of r.counters ?? []) count.set(c, (count.get(c) ?? 0) + 1);
  }
  const top = new Set(rankings.slice(0, 100).map((r) => r.speciesId));
  return [...count.entries()]
    .filter(([id, n]) => n >= 2 && top.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => id)
    .slice(0, 8);
}

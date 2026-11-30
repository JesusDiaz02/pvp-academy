import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { loadRankings, useDb, useRankings } from '../lib/data';
import { useAuth } from '../lib/auth';
import { deleteTeam, newTeamId, saveTeam, useAllTeams } from '../lib/teams';
import { teamDefense, teamOffense, TYPE_ES } from '../lib/typechart';
import type { Team, TeamMember } from '../lib/types';
import { LeagueSelect, Loading, PokeSearch, Sprite, TypeBadge } from '../components/ui';

const MAX_MEMBERS = 6;

export default function TeamEditor() {
  const { teamId = 'nuevo' } = useParams();
  const nav = useNavigate();
  const { data: db, error } = useDb();
  const { user } = useAuth();
  const { teams } = useAllTeams();
  const [team, setTeam] = useState<Team | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!user) return;
    if (teamId === 'nuevo') {
      setTeam({ id: newTeamId(), ownerId: user.uid, ownerName: user.name, name: 'Mi equipo', leagueId: 'all-1500', members: [], notes: '', updatedAt: 0 });
    } else if (teams) {
      setTeam(teams.find((t) => t.id === teamId) ?? null);
    }
  }, [teamId, teams, user]);

  const { data: rankings } = useRankings(team?.leagueId ?? 'all-1500');
  const allowed = useMemo(() => (rankings ? new Set(rankings.map((r) => r.speciesId)) : undefined), [rankings]);

  if (!db) return <Loading error={error} />;
  if (!team) return teams && teamId !== 'nuevo' ? <p>Ese equipo no existe.</p> : <Loading />;

  const canEdit = team.ownerId === user?.uid;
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
    nav('/equipos');
  };

  const onDuplicate = () => {
    if (!user) return;
    const copy = { ...team, id: newTeamId(), ownerId: user.uid, ownerName: user.name, name: `${team.name} (copia)` };
    setTeam(copy);
    nav('/equipos/nuevo', { replace: true });
    saveTeam(copy).then(() => nav(`/equipos/${copy.id}`, { replace: true }));
  };

  return (
    <div className="stack">
      <section className="card stack-sm">
        <input className="title-input" value={team.name} disabled={!canEdit} onChange={(e) => update({ name: e.target.value })} />
        <LeagueSelect db={db} value={team.leagueId} onChange={(leagueId) => canEdit && update({ leagueId })} />
        {!canEdit && <p className="muted small">Equipo de {team.ownerName} (solo lectura).</p>}
      </section>

      {members.map(({ m, p, rk }, i) => {
        const elite = new Set(p.eliteMoves ?? []);
        const opt = (id: string) => (
          <option key={id} value={id}>
            {db.moveById.get(id)?.name ?? id}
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
          </section>
        );
      })}

      {canEdit && team.members.length < MAX_MEMBERS && (
        <section className="card">
          <PokeSearch db={db} allowed={allowed} onSelect={(p) => addMember(p.speciesId)} placeholder={`Agregar Pokémon (${team.members.length}/${MAX_MEMBERS})…`} />
          <p className="muted small">Solo aparecen Pokémon elegibles en esta liga/copa.</p>
        </section>
      )}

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
        ) : (
          <button className="btn" onClick={onDuplicate}>
            Duplicar a mis equipos
          </button>
        )}
        {msg && <span className="small">{msg}</span>}
      </div>
    </div>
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

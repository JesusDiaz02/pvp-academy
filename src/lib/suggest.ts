import type { Db } from './data';
import type { RankingEntry, TeamMember } from './types';
import { effectiveness, TYPE_ES, TYPES } from './typechart';
import { teamIssues } from './playrules';

export type Reason = { kind: 'good' | 'warn' | 'info'; text: string };
export type Suggestion = { speciesId: string; rank: number; score: number; moveset: string[]; reasons: Reason[] };

/** Roles de PvPoke en el mismo orden que `scores`: apertura, cierre, cambio. */
const ROLES = ['apertura (lead)', 'cierre (closer)', 'cambio (switch)'];
const roleOf = (e?: RankingEntry) => {
  const s = (e?.scores ?? []).slice(0, 3);
  return s.length === 3 ? s.indexOf(Math.max(...s)) : -1;
};
/** Cuántos del ranking se consideran como candidatos. */
const POOL = 150;

/**
 * Sugiere Pokémon para completar el equipo. Combina:
 *  - Defensa: resiste los tipos que le pegan fuerte al equipo (y no repite sus debilidades).
 *  - Cobertura: aporta ataques súper eficaces contra tipos que el equipo no cubre.
 *  - Amenazas: vence a los Pokémon que, según PvPoke, les ganan a los del equipo.
 *  - Rol: si al equipo le falta apertura, cierre o cambio.
 *  - Posición en el ranking de la liga (para desempatar).
 * No es una verdad absoluta: son ideas para armar el equipo, no sustituyen el criterio del coach.
 */
export function suggestTeammates(db: Db, rankings: RankingEntry[], members: TeamMember[], opts: { legalOnly: boolean; limit?: number }): Suggestion[] {
  const byId = new Map(rankings.map((r) => [r.speciesId, r]));
  const name = (id: string) => db.byId.get(id)?.speciesName ?? id;
  const typesOf = (id: string) => db.byId.get(id)?.types ?? [];
  const moveType = (id?: string) => (id ? db.moveById.get(id)?.type : undefined);
  const teamIds = new Set(members.map((m) => m.speciesId));
  const hasTeam = members.length > 0;

  // Debilidad neta del equipo por tipo de ataque (débiles - resistentes)
  const net = new Map<string, number>();
  for (const atk of TYPES) {
    let n = 0;
    for (const m of members) {
      const x = effectiveness(atk, typesOf(m.speciesId));
      if (x > 1) n++;
      else if (x < 1) n--;
    }
    if (n > 0) net.set(atk, n);
  }
  // Tipos que el equipo no golpea súper eficaz
  const teamMoveTypes = members.flatMap((m) => [m.fast, ...m.charged].map(moveType)).filter(Boolean) as string[];
  const uncovered = TYPES.filter((def) => !teamMoveTypes.some((mt) => effectiveness(mt, [def]) > 1));
  // Quién le gana al equipo (counters) y a quién le gana el equipo
  const teamCounters = new Map<string, number>();
  const teamBeats = new Set<string>();
  const haveRole = new Set<number>();
  for (const m of members) {
    const e = byId.get(m.speciesId);
    for (const c of e?.counters ?? []) teamCounters.set(c, (teamCounters.get(c) ?? 0) + 1);
    for (const b of e?.matchups ?? []) teamBeats.add(b);
    haveRole.add(roleOf(e));
  }
  const missingRoles = [0, 1, 2].filter((r) => !haveRole.has(r));
  const existingIssues = new Set(teamIssues(db, members));

  const scored: Suggestion[] = [];
  for (const e of rankings.slice(0, POOL)) {
    if (teamIds.has(e.speciesId)) continue;
    const p = db.byId.get(e.speciesId);
    if (!p) continue;
    const [fast, c1, c2] = e.moveset;
    const cand: TeamMember = { speciesId: e.speciesId, fast, charged: [c1, c2] };
    // Reglamento Play! Pokémon: nada que el equipo no pueda llevar a un torneo
    if (opts.legalOnly && teamIssues(db, [...members, cand]).some((x) => !existingIssues.has(x))) continue;

    let score = Math.max(0, 1 - (e.rank - 1) / POOL) * 3; // base: posición en la liga
    const good: Reason[] = [];
    const warn: Reason[] = [];
    const info: Reason[] = [];

    if (hasTeam) {
      // Defensa
      const resisted: string[] = [];
      const shared: string[] = [];
      for (const [atk, n] of net) {
        const m = effectiveness(atk, p.types);
        if (m < 1) {
          score += n * (m < 0.5 ? 1.5 : 1);
          resisted.push(atk);
        } else if (m > 1) {
          score -= n;
          shared.push(atk);
        }
      }
      if (resisted.length) good.push({ kind: 'good', text: `Resiste ${resisted.slice(0, 3).map((t) => TYPE_ES[t]).join(', ')}, donde tu equipo es débil` });
      if (shared.length) warn.push({ kind: 'warn', text: `Débil a ${shared.slice(0, 3).map((t) => TYPE_ES[t]).join(', ')}, como tu equipo` });

      // Cobertura ofensiva
      const candTypes = [fast, c1, c2].map(moveType).filter(Boolean) as string[];
      const newly = uncovered.filter((def) => candTypes.some((mt) => effectiveness(mt, [def]) > 1));
      if (newly.length) {
        score += Math.min(newly.length, 4) * 0.7;
        good.push({ kind: 'good', text: `Cubre ${newly.slice(0, 3).map((t) => TYPE_ES[t]).join(', ')}, sin ataque súper eficaz hasta ahora` });
      }

      // Amenazas del equipo que este Pokémon sí vence
      const beats = (e.matchups ?? []).filter((id) => teamCounters.has(id)).sort((a, b) => (teamCounters.get(b) ?? 0) - (teamCounters.get(a) ?? 0));
      if (beats.length) {
        score += beats.reduce((s, id) => s + (teamCounters.get(id) ?? 0), 0) * 0.8;
        good.push({ kind: 'good', text: `Vence a ${beats.slice(0, 3).map(name).join(', ')}, que le ganan a tu equipo` });
      }
      // Debilidades compartidas (a los mismos Pokémon les pierden los dos) y las que ya tapa el equipo
      const sharedCounters = (e.counters ?? []).filter((id) => teamCounters.has(id));
      if (sharedCounters.length) {
        score -= sharedCounters.reduce((s, id) => s + (teamCounters.get(id) ?? 0), 0) * 0.5;
        warn.push({ kind: 'warn', text: `Pierde contra ${sharedCounters.slice(0, 2).map(name).join(', ')}, igual que tu equipo` });
      }
      const covered = (e.counters ?? []).filter((id) => teamBeats.has(id));
      if (covered.length) {
        score += covered.length * 0.4;
        if (covered.length >= 2) info.push({ kind: 'info', text: `Tu equipo ya vence a ${covered.slice(0, 2).map(name).join(' y ')}, que le ganan a este` });
      }
      // Rol
      const role = roleOf(e);
      if (members.length >= 2 && missingRoles.includes(role)) {
        score += 1.2;
        good.push({ kind: 'good', text: `Aporta ${ROLES[role]}, que le falta al equipo` });
      }
    }
    info.push({ kind: 'info', text: `#${e.rank} en la liga` });
    scored.push({ speciesId: e.speciesId, rank: e.rank, score, moveset: e.moveset, reasons: [...good, ...warn, ...info] });
  }

  scored.sort((a, b) => b.score - a.score);
  // Una sola forma por número de Pokédex (normal u oscuro, no ambos)
  const seenDex = new Set<number>();
  const pool = scored.filter((x) => {
    const dex = db.byId.get(x.speciesId)?.dex ?? -1;
    if (seenDex.has(dex)) return false;
    seenDex.add(dex);
    return true;
  });
  // Variedad: se penaliza repetir tipos entre las sugerencias ya elegidas (si no, salen 4 aceros seguidos)
  const out: Suggestion[] = [];
  const typeCount = new Map<string, number>();
  while (out.length < (opts.limit ?? 6) && pool.length) {
    let best = 0;
    let bestValue = -Infinity;
    pool.forEach((x, i) => {
      const repeated = typesOf(x.speciesId).reduce((n, t) => n + (typeCount.get(t) ?? 0), 0);
      const value = x.score - repeated * 0.35;
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    });
    const [pick] = pool.splice(best, 1);
    out.push(pick);
    for (const t of typesOf(pick.speciesId)) typeCount.set(t, (typeCount.get(t) ?? 0) + 1);
  }
  return out;
}

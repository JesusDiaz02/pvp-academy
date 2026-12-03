import { useEffect, useState } from 'react';
import type { ChangelogEntry, GameMaster, League, Move, Pokemon, RankingEntry, RetiredLeague } from './types';

export type Db = GameMaster & {
  byId: Map<string, Pokemon>;
  moveById: Map<string, Move>;
  leagueById: Map<string, League>;
  retiredById: Map<string, RetiredLeague>;
};

let dbPromise: Promise<Db> | null = null;
const rankingCache = new Map<string, Promise<RankingEntry[]>>();

export function loadDb(): Promise<Db> {
  dbPromise ??= fetch('/data/gamemaster.json')
    .then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar gamemaster (${r.status})`);
      return r.json() as Promise<GameMaster>;
    })
    .then((gm) => {
      // Cada ataque lleva sus nombres en español para mostrarlos según el idioma elegido
      for (const m of gm.moves) m.i18n = { es: gm.moveNames?.es[m.moveId], la: gm.moveNames?.la[m.moveId] };
      // Cada Pokémon lleva el id de su sprite (las formas tienen el suyo)
      for (const p of gm.pokemon) p.spriteId = gm.spriteIds?.[p.speciesId] ?? p.dex;
      return gm;
    })
    .then((gm) => ({
      ...gm,
      byId: new Map(gm.pokemon.map((p) => [p.speciesId, p])),
      moveById: new Map(gm.moves.map((m) => [m.moveId, m])),
      leagueById: new Map(gm.leagues.map((l) => [l.id, l])),
      retiredById: new Map((gm.retired ?? []).map((l) => [l.id, l])),
    }));
  return dbPromise;
}

export function loadRankings(leagueId: string): Promise<RankingEntry[]> {
  let p = rankingCache.get(leagueId);
  if (!p) {
    p = fetch(`/data/rankings/${leagueId}.json`).then((r) => {
      if (!r.ok) throw new Error(`No hay rankings para ${leagueId}`);
      return r.json();
    });
    rankingCache.set(leagueId, p);
  }
  return p;
}

function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  useEffect(() => {
    let alive = true;
    setState({});
    fn().then(
      (data) => alive && setState({ data }),
      (e) => alive && setState({ error: String(e?.message ?? e) }),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

let changelogPromise: Promise<ChangelogEntry[]> | null = null;
export function loadChangelog(): Promise<ChangelogEntry[]> {
  // Si todavía no hay changelog (404), simplemente no hay novedades.
  changelogPromise ??= fetch('/data/changelog.json').then((r) => (r.ok ? r.json() : []), () => []);
  return changelogPromise;
}

export const useDb = () => useAsync(loadDb, []);
export const useChangelog = () => useAsync(loadChangelog, []);

/** Nombre de una liga o copa, incluso si ya terminó. */
export function leagueInfo(db: Db, id: string) {
  const l = db.leagueById.get(id);
  if (l) return { title: l.title, retired: false };
  const r = db.retiredById.get(id);
  return { title: r?.title ?? id, retired: true };
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });
export const useRankings = (leagueId: string) => useAsync(() => loadRankings(leagueId), [leagueId]);

export const leagueShort = (cp: number) =>
  cp === 500 ? 'Little' : cp === 1500 ? 'Super' : cp === 2500 ? 'Ultra' : 'Master';

/** Sprites de PokeAPI: por número de Pokédex, o por id propio si es una forma regional. */
export const spriteUrl = (id: number) => `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;

/** Datos PvP de un movimiento: daño por turno, energía por turno, daño por energía. */
export function moveStats(m: Move) {
  const turns = m.turns ?? Math.max(1, Math.round(m.cooldown / 500));
  if (m.energyGain > 0) {
    return { kind: 'fast' as const, turns, dpt: m.power / turns, ept: m.energyGain / turns };
  }
  return { kind: 'charged' as const, dpe: m.energy ? m.power / m.energy : 0 };
}

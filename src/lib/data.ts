import { useEffect, useState } from 'react';
import type { GameMaster, League, Move, Pokemon, RankingEntry } from './types';

export type Db = GameMaster & {
  byId: Map<string, Pokemon>;
  moveById: Map<string, Move>;
  leagueById: Map<string, League>;
};

let dbPromise: Promise<Db> | null = null;
const rankingCache = new Map<string, Promise<RankingEntry[]>>();

export function loadDb(): Promise<Db> {
  dbPromise ??= fetch('/data/gamemaster.json')
    .then((r) => {
      if (!r.ok) throw new Error(`No se pudo cargar gamemaster (${r.status})`);
      return r.json() as Promise<GameMaster>;
    })
    .then((gm) => ({
      ...gm,
      byId: new Map(gm.pokemon.map((p) => [p.speciesId, p])),
      moveById: new Map(gm.moves.map((m) => [m.moveId, m])),
      leagueById: new Map(gm.leagues.map((l) => [l.id, l])),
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

export const useDb = () => useAsync(loadDb, []);
export const useRankings = (leagueId: string) => useAsync(() => loadRankings(leagueId), [leagueId]);

export const leagueShort = (cp: number) =>
  cp === 500 ? 'Little' : cp === 1500 ? 'Super' : cp === 2500 ? 'Ultra' : 'Master';

/** Sprites de PokeAPI por número de Pokédex (las formas usan el sprite base). */
export const spriteUrl = (dex: number) =>
  `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${dex}.png`;

/** Datos PvP de un movimiento: daño por turno, energía por turno, daño por energía. */
export function moveStats(m: Move) {
  const turns = m.turns ?? Math.max(1, Math.round(m.cooldown / 500));
  if (m.energyGain > 0) {
    return { kind: 'fast' as const, turns, dpt: m.power / turns, ept: m.energyGain / turns };
  }
  return { kind: 'charged' as const, dpe: m.energy ? m.power / m.energy : 0 };
}

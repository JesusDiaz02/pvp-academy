export type Stats = { atk: number; def: number; hp: number };

export type Pokemon = {
  speciesId: string;
  speciesName: string;
  dex: number;
  /** Id del sprite en PokeAPI: el del número de Pokédex, o uno propio si es una forma (Alola, Galar…). */
  spriteId?: number;
  baseStats: Stats;
  types: string[];
  fastMoves: string[];
  chargedMoves: string[];
  eliteMoves?: string[];
  tags?: string[];
};

export type Move = {
  moveId: string;
  name: string;
  type: string;
  power: number;
  energy: number;
  energyGain: number;
  turns?: number;
  cooldown: number;
  buffs?: number[];
  buffTarget?: 'self' | 'opponent' | 'both';
  buffApplyChance?: string;
  archetype?: string;
  /** Nombres oficiales en español (se agregan al cargar los datos). */
  i18n?: { es?: string; la?: string };
};

export type League = {
  id: string;
  title: string;
  cup: string;
  cp: number;
  core: boolean;
  rules?: string[];
  count: number;
};

export type RankingEntry = {
  rank: number;
  speciesId: string;
  score: number;
  moveset: string[];
  fastUsage?: { moveId: string; uses: number }[];
  chargedUsage?: { moveId: string; uses: number }[];
  matchups?: string[];
  counters?: string[];
  /** [lead, closer, switch, charger, attacker, consistency] */
  scores?: number[];
  product?: number;
};

export type RetiredLeague = League & { retiredAt: string };

export type GameMaster = {
  meta: { source: string; gamemasterTimestamp: string; syncedAt: string };
  pokemon: Pokemon[];
  moves: Move[];
  leagues: League[];
  /** Copas que PvPoke ya no publica; se conservan para no romper equipos guardados. */
  retired?: RetiredLeague[];
  /** moveId → nombre en español de España (es) y de Latinoamérica (la). */
  moveNames?: { es: Record<string, string>; la: Record<string, string> };
  /** speciesId → id de sprite de PokeAPI, solo para las formas con sprite propio. */
  spriteIds?: Record<string, number>;
};

/** Una entrada de public/data/changelog.json (la genera scripts/sync-data.mjs). */
export type ChangelogEntry = {
  date: string;
  gamemasterTimestamp: string;
  gamemasterChanged: boolean;
  firstSync: boolean;
  added: { id: string; title: string }[];
  removed: { id: string; title: string }[];
  newPokemon: string[];
  newMoves: string[];
  moveChanges: { moveId: string; name: string; diffs: { field: string; from: unknown; to: unknown }[] }[];
  rankingChanges: { leagueId: string; title: string; movers: { speciesId: string; from: number | null; to: number | null }[] }[];
  leaguesUpdated: number;
};

export type TeamMember = {
  speciesId: string;
  fast: string;
  charged: [string, string?];
  ivs?: Stats;
  level?: number;
  /** Tiene el potenciador de mejor compañero (máx. 1 por equipo según Play! Pokémon). */
  buddy?: boolean;
};

export type Team = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  leagueId: string;
  members: TeamMember[];
  notes?: string;
  updatedAt: number;
  /** Comentario del coach: solo lo escribe un admin. */
  coachNotes?: string;
  coachName?: string;
  coachAt?: number;
};

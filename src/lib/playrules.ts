import type { Db } from './data';
import type { TeamMember } from './types';

/**
 * Reglas de equipo de la Serie de Campeonatos de Pokémon GO (Play! Pokémon).
 * Fuentes:
 *  - Manual de reglas de los torneos de Pokémon GO, revisión del 1 de septiembre de 2026 (§5.1).
 *  - Lista de Pokémon que no pueden combatir, consultada el 30 de noviembre de 2026.
 * Hay que revisar ambos documentos de vez en cuando: Play! Pokémon los actualiza sin aviso.
 */
export const RULES_SOURCES = {
  handbook: 'https://www.pokemon.com/static-assets/content-assets/cms2-es-es/pdf/play-pokemon/rules/play-pokemon-pokemon-go-tournament-handbook-es.pdf',
  banList: 'https://www.pokemon.com/es/play-pokemon/sobre/lista-de-pokemon-que-no-pueden-combatir-en-la-serie-de-campeonatos-de-pokemon-go-de-play-pokemon',
  checkedAt: '30/11/2026',
};

export const TEAM_MIN = 3;
export const TEAM_MAX = 6;

/** Prohibidos (IDs de PvPoke). Donde la lista oficial permite la versión oscura, el ID *_shadow no está aquí. */
const BANNED = new Set([
  'sliggoo_hisuian', 'goodra_hisuian', 'minior_core',
  'cobalion', 'terrakion', 'virizion',
  'reshiram', 'zekrom', // oscuro permitido
  'landorus_incarnate', 'landorus_therian', // oscuro (Avatar) permitido
  'kyurem', 'kyurem_black', 'kyurem_white',
  'tapu_koko', 'tapu_lele', 'tapu_bulu',
  'solgaleo', 'lunala',
  'zacian_hero', 'zacian_crowned_sword', 'zamazenta_hero', 'zamazenta_crowned_shield',
  'enamorus_incarnate', 'enamorus_therian',
  'groudon', 'kyogre', 'dialga', 'palkia', // oscuro permitido
  'dialga_origin', 'palkia_origin',
  'thundurus_incarnate', 'thundurus_therian', 'tornadus_incarnate', 'tornadus_therian', // oscuro (Avatar) permitido
  'mewtwo', 'mewtwo_armored', // oscuro permitido
  'volcanion', 'ditto', 'shedinja', 'xerneas', 'yveltal', 'mudbray', 'mudsdale',
]);

/** Prohibidos solo con cierto ataque. */
const BANNED_MOVES: Record<string, string> = {
  grimer: 'ACID', grimer_shadow: 'ACID', muk: 'ACID', muk_shadow: 'ACID',
  koffing: 'ACID', koffing_shadow: 'ACID', weezing: 'ACID', weezing_shadow: 'ACID',
  chansey: 'PSYBEAM',
  staryu: 'QUICK_ATTACK', staryu_shadow: 'QUICK_ATTACK', starmie: 'QUICK_ATTACK', starmie_shadow: 'QUICK_ATTACK',
  porygon: 'QUICK_ATTACK', porygon_shadow: 'QUICK_ATTACK', pichu: 'QUICK_ATTACK',
};

/** No se puede usar un Pokémon megaevolucionado o con Regresión Primigenia (§5.1.2). */
const isMegaOrPrimal = (id: string) => /_mega(_|$)|_primal(_|$)/.test(id);

export const isBanned = (speciesId: string) => BANNED.has(speciesId) || isMegaOrPrimal(speciesId);

/** Problemas del equipo según el reglamento. Lista vacía = equipo legal. */
export function teamIssues(db: Db, members: TeamMember[], opts: { checkSize?: boolean } = {}): string[] {
  const issues: string[] = [];
  const name = (id: string) => db.byId.get(id)?.speciesName ?? id;
  if (opts.checkSize && (members.length < TEAM_MIN || members.length > TEAM_MAX)) {
    issues.push(`El equipo debe tener entre ${TEAM_MIN} y ${TEAM_MAX} Pokémon (tiene ${members.length}).`);
  }
  for (const m of members) {
    if (isMegaOrPrimal(m.speciesId)) issues.push(`${name(m.speciesId)}: no se permiten megaevoluciones ni Regresión Primigenia.`);
    else if (BANNED.has(m.speciesId)) issues.push(`${name(m.speciesId)} está en la lista de Pokémon que no pueden combatir.`);
    const bm = BANNED_MOVES[m.speciesId];
    if (bm && (m.fast === bm || m.charged.includes(bm))) issues.push(`${name(m.speciesId)} no puede llevar ${db.moveById.get(bm)?.name ?? bm}.`);
  }
  // Mismo número de Pokédex (incluye normal + oscuro de la misma especie)
  const byDex = new Map<number, string[]>();
  for (const m of members) {
    const p = db.byId.get(m.speciesId);
    if (p) byDex.set(p.dex, [...(byDex.get(p.dex) ?? []), p.speciesName]);
  }
  for (const [dex, names] of byDex) if (names.length > 1) issues.push(`Pokédex #${dex} repetido: ${names.join(' y ')}. No puede haber dos con el mismo número.`);
  if (members.filter((m) => m.buddy).length > 1) issues.push('Solo un Pokémon puede tener el potenciador de mejor compañero.');
  return issues;
}

// Descarga el gamemaster y los rankings de PvPoke (MIT) y genera
// archivos JSON reducidos en public/data/ para la app.
// Uso: npm run sync-data
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const BASE = 'https://raw.githubusercontent.com/pvpoke/pvpoke/master/src/data';
const OUT = join(import.meta.dirname, '..', 'public', 'data');

// Ligas abiertas que siempre mostramos
const CORE_LEAGUES = [
  { id: 'all-500', title: 'Liga Little', cup: 'all', cp: 500, core: true },
  { id: 'all-1500', title: 'Liga Super', cup: 'all', cp: 1500, core: true },
  { id: 'all-2500', title: 'Liga Ultra', cup: 'all', cp: 2500, core: true },
  { id: 'all-10000', title: 'Liga Master', cup: 'all', cp: 10000, core: true },
];

async function getJson(path) {
  const res = await fetch(`${BASE}/${path}`);
  if (!res.ok) throw new Error(`${res.status} al descargar ${path}`);
  return res.json();
}

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

async function main() {
  await mkdir(OUT, { recursive: true });
  console.log('Descargando gamemaster…');
  const gm = await getJson('gamemaster.json');

  const pokemon = gm.pokemon
    .filter((p) => p.released !== false)
    .map((p) => ({
      ...pick(p, ['speciesId', 'speciesName', 'dex', 'baseStats', 'types', 'fastMoves', 'chargedMoves', 'eliteMoves', 'tags']),
      types: p.types.filter((t) => t !== 'none'),
    }));

  const moves = gm.moves.map((m) =>
    pick(m, ['moveId', 'name', 'type', 'power', 'energy', 'energyGain', 'turns', 'cooldown', 'buffs', 'buffTarget', 'buffApplyChance', 'archetype']),
  );

  // Copas temáticas / formatos activos con rankings
  const themed = gm.formats
    .filter((f) => f.cup !== 'custom' && !f.hideRankings && f.cup !== 'all')
    .map((f) => ({ id: `${f.cup}-${f.cp}`, title: f.title, cup: f.cup, cp: f.cp, core: false, rules: f.rules ?? [] }));

  const leagues = [...CORE_LEAGUES, ...themed];
  const cups = Object.fromEntries(
    gm.cups.map((c) => [c.name, pick(c, ['name', 'title', 'include', 'exclude', 'levelCap', 'partySize'])]),
  );

  await mkdir(join(OUT, 'rankings'), { recursive: true });
  const okLeagues = [];
  for (const lg of leagues) {
    try {
      const raw = await getJson(`rankings/${lg.cup}/overall/rankings-${lg.cp}.json`);
      const slim = raw.map((r, i) => ({
        rank: i + 1,
        speciesId: r.speciesId,
        score: r.score,
        moveset: r.moveset,
        fastUsage: r.moves?.fastMoves?.slice(0, 3),
        chargedUsage: r.moves?.chargedMoves?.slice(0, 4),
        matchups: r.matchups?.map((m) => m.opponent),
        counters: r.counters?.map((m) => m.opponent),
        scores: r.scores,
        product: r.stats?.product,
      }));
      await writeFile(join(OUT, 'rankings', `${lg.id}.json`), JSON.stringify(slim));
      okLeagues.push({ ...lg, count: slim.length });
      console.log(`  ✓ ${lg.title} (${slim.length})`);
    } catch (e) {
      console.warn(`  ✗ ${lg.title}: ${e.message}`);
    }
  }

  const meta = { source: 'PvPoke (MIT) — github.com/pvpoke/pvpoke', gamemasterTimestamp: gm.timestamp, syncedAt: new Date().toISOString() };
  await writeFile(join(OUT, 'gamemaster.json'), JSON.stringify({ meta, pokemon, moves, cups, leagues: okLeagues }));
  console.log(`Listo: ${pokemon.length} Pokémon, ${moves.length} movimientos, ${okLeagues.length} ligas.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

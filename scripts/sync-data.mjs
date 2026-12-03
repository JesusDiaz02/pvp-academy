// Descarga el gamemaster y los rankings de PvPoke (MIT) y genera
// archivos JSON reducidos en public/data/ para la app.
// Compara con la copia anterior y, si algo cambió, agrega una entrada a
// public/data/changelog.json (novedades que se muestran en la app).
// Si no cambió nada, no toca ningún archivo.
// Uso: npm run sync-data
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildMoveNames } from './move-names.mjs';
import { buildSpriteIds } from './sprites.mjs';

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

const readJson = (file) => readFile(file, 'utf8').then(JSON.parse, () => null);
const CHANGELOG_MAX = 60;
/** Campos de un ataque que, si cambian, son un ajuste de balance. */
const MOVE_FIELDS = ['power', 'energy', 'energyGain', 'turns', 'cooldown', 'buffs', 'buffApplyChance'];

/** Pokémon que más se movieron en el ranking (entran o salen del top 20, o se mueven 5+ puestos). */
function findMovers(oldList, newList) {
  const oldRank = new Map(oldList.map((r) => [r.speciesId, r.rank]));
  const newRank = new Map(newList.map((r) => [r.speciesId, r.rank]));
  const out = [];
  for (const r of newList.slice(0, 20)) {
    const from = oldRank.get(r.speciesId);
    if (from === undefined || from - r.rank >= 5) out.push({ speciesId: r.speciesId, from: from ?? null, to: r.rank });
  }
  for (const r of oldList.slice(0, 20)) {
    const to = newRank.get(r.speciesId);
    if (to === undefined || to - r.rank >= 5) out.push({ speciesId: r.speciesId, from: r.rank, to: to ?? null });
  }
  const delta = (m) => Math.abs((m.from ?? 999) - (m.to ?? 999));
  return out.sort((a, b) => delta(b) - delta(a)).slice(0, 6);
}

/** Salidas para GitHub Actions. important = vale la pena avisar (no solo rankings). */
async function setOutput(changed, summary, important = false) {
  if (!process.env.GITHUB_OUTPUT) return;
  await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\nimportant=${important}\nsummary=${summary.replace(/\n/g, ' ')}\n`);
}

const pick = (obj, keys) =>
  Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]]));

async function main() {
  await mkdir(OUT, { recursive: true });
  const prev = await readJson(join(OUT, 'gamemaster.json'));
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
  const toWrite = new Map(); // archivo -> contenido, se escribe solo si hubo cambios
  const rankingChanges = [];
  for (const lg of leagues) {
    const file = join(OUT, 'rankings', `${lg.id}.json`);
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
      const json = JSON.stringify(slim);
      const old = await readFile(file, 'utf8').catch(() => null);
      if (old !== json) {
        toWrite.set(file, json);
        if (old) {
          const movers = findMovers(JSON.parse(old), slim);
          rankingChanges.push({ leagueId: lg.id, title: lg.title, movers });
        }
      }
      okLeagues.push({ ...lg, count: slim.length });
      console.log(`  ✓ ${lg.title} (${slim.length})${old !== json ? ' · cambió' : ''}`);
    } catch (e) {
      // Falla de descarga: si la liga ya existía, se conserva la copia anterior.
      const before = prev?.leagues?.find((l) => l.id === lg.id);
      if (before) okLeagues.push(before);
      console.warn(`  ✗ ${lg.title}: ${e.message}${before ? ' (se conserva la anterior)' : ''}`);
    }
  }

  // --- Qué cambió respecto a la copia anterior ---
  const now = new Date().toISOString();
  const prevIds = new Set((prev?.leagues ?? []).map((l) => l.id));
  const newIds = new Set(okLeagues.map((l) => l.id));
  const added = okLeagues.filter((l) => prev && !prevIds.has(l.id)).map((l) => ({ id: l.id, title: l.title }));
  const removed = (prev?.leagues ?? []).filter((l) => !newIds.has(l.id)).map((l) => ({ id: l.id, title: l.title }));
  // Copas terminadas: se recuerdan para que los equipos guardados no se rompan.
  // Sus archivos de rankings NO se borran.
  const retired = [
    ...(prev?.retired ?? []).filter((r) => !newIds.has(r.id)),
    ...(prev?.leagues ?? []).filter((l) => !newIds.has(l.id)).map((l) => ({ ...l, retiredAt: now })),
  ];
  const prevSpecies = new Set((prev?.pokemon ?? []).map((p) => p.speciesId));
  const newPokemon = prev ? pokemon.filter((p) => !prevSpecies.has(p.speciesId)).map((p) => p.speciesId) : [];
  const prevMoves = new Map((prev?.moves ?? []).map((m) => [m.moveId, m]));
  const moveChanges = [];
  for (const m of moves) {
    const o = prevMoves.get(m.moveId);
    if (!o) continue;
    const diffs = MOVE_FIELDS.filter((f) => JSON.stringify(o[f]) !== JSON.stringify(m[f])).map((f) => ({ field: f, from: o[f] ?? null, to: m[f] ?? null }));
    if (diffs.length) moveChanges.push({ moveId: m.moveId, name: m.name, diffs });
  }
  const newMoves = prev ? moves.filter((m) => !prevMoves.has(m.moveId)).map((m) => m.name) : [];
  const gamemasterChanged = prev?.meta?.gamemasterTimestamp !== gm.timestamp;

  // Nombres de ataques en español (España / Latinoamérica). Si falla la descarga, se
  // conservan los anteriores: no es motivo para dejar de actualizar el resto.
  let moveNames = prev?.moveNames ?? null;
  try {
    const r = await buildMoveNames(moves);
    moveNames = r.names;
    console.log(`Nombres en español: ${Object.keys(r.names.es).length} ataques${r.missing.length ? ` (sin traducir: ${r.missing.join(', ')})` : ''}`);
  } catch (e) {
    console.warn(`  ✗ Nombres en español: ${e.message} (se conservan los anteriores)`);
  }
  const namesChanged = JSON.stringify(moveNames) !== JSON.stringify(prev?.moveNames ?? null);

  // Sprite propio de cada forma (Ninetales de Alola, Corsola de Galar…). Igual: si falla, se conservan.
  let spriteIds = prev?.spriteIds ?? null;
  try {
    const r = await buildSpriteIds(pokemon);
    spriteIds = r.ids;
    console.log(`Sprites de formas: ${Object.keys(r.ids).length}${r.unresolved.length ? ` (con el sprite base: ${r.unresolved.length})` : ''}`);
  } catch (e) {
    console.warn(`  ✗ Sprites de formas: ${e.message} (se conservan los anteriores)`);
  }
  const spritesChanged = JSON.stringify(spriteIds) !== JSON.stringify(prev?.spriteIds ?? null);

  const changed = !prev || gamemasterChanged || namesChanged || spritesChanged || added.length || removed.length || toWrite.size || newPokemon.length || moveChanges.length;
  if (!changed) {
    console.log('Sin cambios respecto a la copia actual. No se modificó nada.');
    await setOutput(false, '');
    return;
  }

  const entry = {
    date: now,
    gamemasterTimestamp: gm.timestamp,
    gamemasterChanged,
    firstSync: !prev,
    added,
    removed,
    newPokemon: newPokemon.slice(0, 30),
    newMoves: newMoves.slice(0, 20),
    moveChanges: moveChanges.slice(0, 30),
    rankingChanges: rankingChanges.filter((r) => r.movers.length),
    leaguesUpdated: rankingChanges.length,
  };
  const changelog = (await readJson(join(OUT, 'changelog.json'))) ?? [];
  // Si solo cambiaron las traducciones no hay nada que contar en Novedades
  const onlyExtras = prev && !gamemasterChanged && !added.length && !removed.length && !toWrite.size && !newPokemon.length && !moveChanges.length;
  if (!onlyExtras) changelog.unshift(entry);

  for (const [file, json] of toWrite) await writeFile(file, json);
  const meta = { source: 'PvPoke (MIT) — github.com/pvpoke/pvpoke', gamemasterTimestamp: gm.timestamp, syncedAt: now };
  await writeFile(join(OUT, 'gamemaster.json'), JSON.stringify({ meta, pokemon, moves, cups, leagues: okLeagues, retired, moveNames, spriteIds }));
  await writeFile(join(OUT, 'changelog.json'), JSON.stringify(changelog.slice(0, CHANGELOG_MAX)));

  const summary = [
    added.length && `nuevas: ${added.map((l) => l.title).join(', ')}`,
    removed.length && `terminadas: ${removed.map((l) => l.title).join(', ')}`,
    gamemasterChanged && 'game master actualizado',
    moveChanges.length && `${moveChanges.length} ataques ajustados`,
    newPokemon.length && `${newPokemon.length} Pokémon nuevos`,
    rankingChanges.length && `${rankingChanges.length} rankings actualizados`,
    namesChanged && 'nombres de ataques en español',
    spritesChanged && 'sprites de formas',
  ]
    .filter(Boolean)
    .join('; ');
  console.log(`Cambios: ${summary || 'primera sincronización'}`);
  console.log(`Listo: ${pokemon.length} Pokémon, ${moves.length} movimientos, ${okLeagues.length} ligas.`);
  const important = Boolean(added.length || removed.length || gamemasterChanged || moveChanges.length || newPokemon.length);
  await setOutput(true, summary || 'primera sincronización', important);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

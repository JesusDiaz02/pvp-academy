// Sprites por forma. PvPoke identifica las formas por nombre ("ninetales_alolan") y la app
// usaba solo el número de Pokédex, así que Ninetales de Alola salía como el de Kanto.
// PokeAPI guarda cada forma con su propio id (Ninetales de Alola = 10104): aquí se arma
// el mapa speciesId → id, solo para las formas que necesitan un sprite distinto del base.

const ALIAS = { alolan: 'alola', galarian: 'galar', hisuian: 'hisui', paldean: 'paldea' };
/** Nombres que no salen de la regla general. */
const OVERRIDE = {
  tauros_aqua: 'tauros-paldea-aqua-breed',
  tauros_blaze: 'tauros-paldea-blaze-breed',
  tauros_combat: 'tauros-paldea-combat-breed',
  zacian_crowned_sword: 'zacian-crowned',
  zamazenta_crowned_shield: 'zamazenta-crowned',
  meowstic_female: 'meowstic-female',
  oinkologne_female: 'oinkologne-female',
  deoxys_attack: 'deoxys-attack',
  deoxys_defense: 'deoxys-defense',
  deoxys_speed: 'deoxys-speed',
  zygarde_10: 'zygarde-10',
  zygarde_complete: 'zygarde-complete',
  necrozma_dawn_wings: 'necrozma-dawn',
  necrozma_dusk_mane: 'necrozma-dusk',
};

async function getJson(url) {
  const headers = process.env.GITHUB_TOKEN && url.startsWith('https://api.github.com') ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {};
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(`${r.status} al descargar ${url}`);
  return r.json();
}

/**
 * Devuelve { ids, unresolved }: ids = { speciesId: idDePokeAPI } solo para formas con sprite propio;
 * unresolved = formas que se quedan con el sprite base. Lanza error si no se pudo consultar PokeAPI.
 */
export async function buildSpriteIds(pokemon) {
  const [list, tree] = await Promise.all([
    getJson('https://pokeapi.co/api/v2/pokemon?limit=3000'),
    getJson('https://api.github.com/repos/PokeAPI/sprites/git/trees/master:sprites/pokemon'),
  ]);
  if (tree.truncated) throw new Error('lista de sprites incompleta');
  const idByName = new Map(list.results.map((x) => [x.name, Number(/\/(\d+)\/?$/.exec(x.url)[1])]));
  const hasSprite = new Set(tree.tree.map((f) => /^(\d+)\.png$/.exec(f.path)?.[1]).filter(Boolean).map(Number));

  const ids = {};
  const unresolved = [];
  for (const p of pokemon) {
    const id0 = p.speciesId.replace(/_shadow$/, ''); // el oscuro usa el mismo sprite
    const candidate = OVERRIDE[id0] ?? id0.split('_').map((t) => ALIAS[t] ?? t).join('-');
    const id = idByName.get(candidate);
    if (id === undefined) {
      // Sin entrada propia en PokeAPI: se queda con el sprite base (si es una forma)
      if (id0.includes('_')) unresolved.push(p.speciesId);
      continue;
    }
    if (id !== p.dex && hasSprite.has(id)) ids[p.speciesId] = id;
    else if (id !== p.dex) unresolved.push(p.speciesId);
  }
  return { ids, unresolved };
}

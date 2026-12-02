// Nombres oficiales de los ataques en español (España) y español (Latinoamérica),
// sacados de los textos del juego que publica PokeMiners. PvPoke solo trae inglés.
//
// 1. El game master de Pokémon GO da el número de cada ataque (COMBAT_V0013_MOVE_WRAP → 0013).
// 2. Ese número da la clave del texto: move_name_0013 → "Constricción".
// 3. Lo que no se encuentra así (variantes propias de PvPoke) se resuelve con reglas o por el
//    nombre en inglés; si nada funciona, queda en inglés.

const PM = 'https://raw.githubusercontent.com/PokeMiners';
const LANGS = {
  en: { apk: 'english', remote: 'English' },
  es: { apk: 'spanish', remote: 'Spanish' },
  la: { apk: 'latinamericanspanish', remote: 'LatinAmericanSpanish' },
};
const TYPE_NAMES = {
  es: { bug: 'Bicho', dark: 'Siniestro', dragon: 'Dragón', electric: 'Eléctrico', fairy: 'Hada', fighting: 'Lucha', fire: 'Fuego', flying: 'Volador', ghost: 'Fantasma', grass: 'Planta', ground: 'Tierra', ice: 'Hielo', normal: 'Normal', poison: 'Veneno', psychic: 'Psíquico', rock: 'Roca', steel: 'Acero', water: 'Agua' },
};

async function getText(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${r.status} al descargar ${url}`);
  return r.text();
}

/** Textos del juego de un idioma: APK + "Remote" (este último trae los ataques más nuevos). */
async function loadTexts({ apk, remote }) {
  const out = {};
  const json = JSON.parse(await getText(`${PM}/pogo_assets/master/Texts/Latest%20APK/JSON/i18n_${apk}.json`)).data;
  for (let i = 0; i < json.length; i += 2) out[json[i]] = json[i + 1];
  let key = null;
  for (const line of (await getText(`${PM}/pogo_assets/master/Texts/Latest%20Remote/${remote}.txt`)).split('\n')) {
    if (line.startsWith('RESOURCE ID: ')) key = line.slice(13).trim();
    else if (line.startsWith('TEXT: ') && key) {
      out[key] = line.slice(6).trimEnd();
      key = null;
    }
  }
  return out;
}

/**
 * Respaldo para ataques que el juego todavía no trae traducidos (o trae en inglés):
 * su nombre oficial en la saga principal, que es el mismo para España y Latinoamérica.
 * Solo se usa si los textos del juego no tienen otro nombre.
 */
const FALLBACK = {
  BEAK_BLAST: 'Pico Cañón', CHILLING_WATER: 'Agua Fría', DIVE: 'Buceo', DRUM_BEATING: 'Batería Asalto',
  GIGATON_HAMMER: 'Martillo Colosal', GLAIVE_RUSH: 'Asalto Espadón', GULP_MISSILE_ARROKUDA: 'Tragamisil (Arrokuda)',
  GULP_MISSILE_PIKACHU: 'Tragamisil (Pikachu)', KOWTOW_CLEAVE: 'Genufendiente', MIND_BLOWN: 'Cabeza Sorpresa',
  PLASMA_FISTS: 'Puño Plasma', PYRO_BALL: 'Balón Ígneo', SECRET_SWORD: 'Espada Mística', SNIPE_SHOT: 'Disparo Certero',
  SOAK: 'Anegar', SPRINGTIDE_STORM: 'Ciclón Primavera',
};

const norm = (s) => s.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');

/**
 * Devuelve { es: {moveId: nombre}, la: {...} } para los ataques de PvPoke.
 * Si algo falla al descargar, devuelve null (la app sigue mostrando inglés).
 */
export async function buildMoveNames(pvpokeMoves) {
  const [gm, en, es, la] = await Promise.all([
    getText(`${PM}/game_masters/master/latest/latest.json`).then(JSON.parse),
    loadTexts(LANGS.en),
    loadTexts(LANGS.es),
    loadTexts(LANGS.la),
  ]);
  const texts = { es, la };

  // moveId del juego (sin _FAST) → número
  const num = new Map();
  for (const e of gm) {
    const m = /^COMBAT_V(\d{4})_MOVE_(.+)$/.exec(e.templateId ?? '');
    if (m) num.set(m[2].replace(/_FAST$/, ''), m[1]);
  }
  // nombre en inglés normalizado → número (respaldo)
  const byEnglish = new Map();
  for (const [k, v] of Object.entries(en)) {
    const m = /^move_name_(\d{4})$/.exec(k);
    if (m && !byEnglish.has(norm(v))) byEnglish.set(norm(v), m[1]);
  }
  const byId = new Map(pvpokeMoves.map((m) => [m.moveId, m]));

  const out = { es: {}, la: {} };
  const missing = [];
  const resolve = (lang, mv, depth = 0) => {
    const t = texts[lang];
    const fromNum = (n) => (n && t[`move_name_${n}`]) || null;
    let name = fromNum(num.get(mv.moveId));
    if (!name && depth < 2) {
      // Variantes propias de PvPoke
      const plus = /^(.+)_PLUS$/.exec(mv.moveId);
      const hp = /^HIDDEN_POWER_([A-Z]+)$/.exec(mv.moveId);
      const aegis = /^AEGISLASH_CHARGE_(.+)$/.exec(mv.moveId);
      if (plus && byId.has(plus[1])) name = resolve(lang, byId.get(plus[1]), depth + 1) + '+';
      else if (hp) name = `${fromNum(byEnglish.get('hiddenpower')) ?? 'Hidden Power'} (${TYPE_NAMES.es[hp[1].toLowerCase()] ?? hp[1]})`;
      else if (aegis && byId.has(aegis[1])) name = resolve(lang, byId.get(aegis[1]), depth + 1);
    }
    if (!name) name = fromNum(byEnglish.get(norm(mv.name)));
    // Texto del juego idéntico al inglés = todavía sin traducir
    if ((!name || norm(name) === norm(mv.name)) && FALLBACK[mv.moveId]) name = FALLBACK[mv.moveId];
    if (!name && /_PLUS$/.test(mv.moveId) && FALLBACK[mv.moveId.replace(/_PLUS$/, '')]) name = FALLBACK[mv.moveId.replace(/_PLUS$/, '')] + '+';
    return name;
  };
  for (const mv of pvpokeMoves) {
    for (const lang of ['es', 'la']) {
      const name = resolve(lang, mv);
      if (name && name !== mv.name) out[lang][mv.moveId] = name;
      if (!name && lang === 'es') missing.push(mv.name);
    }
  }
  return { names: out, missing };
}

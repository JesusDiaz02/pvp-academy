import type { Stats } from './types';

// Tabla de CP Multiplier por nivel (1 → 55, pasos de 0.5). Fuente: PvPoke.
// índice = (nivel - 1) * 2
export const CPMS = [0.0939999967813491, 0.135137430784308, 0.166397869586944, 0.192650914456886, 0.215732470154762, 0.236572655026622, 0.255720049142837, 0.273530381100769, 0.29024988412857, 0.306057381335773, 0.321087598800659, 0.335445032295077, 0.349212676286697, 0.36245774877879, 0.375235587358474, 0.387592411085168, 0.399567276239395, 0.41119354951725, 0.422500014305114, 0.432926413410414, 0.443107545375824, 0.453059953871985, 0.46279838681221, 0.472336077786704, 0.481684952974319, 0.490855810259008, 0.499858438968658, 0.508701756943992, 0.517393946647644, 0.525942508771329, 0.534354329109191, 0.542635762230353, 0.550792694091796, 0.558830599438087, 0.566754519939422, 0.574569148039264, 0.582278907299041, 0.589887911977272, 0.59740000963211, 0.604823657502073, 0.61215728521347, 0.61940411056605, 0.626567125320434, 0.633649181622743, 0.640652954578399, 0.647580963301656, 0.654435634613037, 0.661219263506722, 0.667934000492096, 0.674581899290818, 0.681164920330047, 0.687684905887771, 0.694143652915954, 0.700542893277978, 0.706884205341339, 0.713169102333341, 0.719399094581604, 0.725575616972598, 0.731700003147125, 0.734741011137376, 0.737769484519958, 0.740785574597326, 0.743789434432983, 0.746781208702482, 0.749761044979095, 0.752729105305821, 0.75568550825119, 0.758630366519684, 0.761563837528228, 0.764486065255226, 0.767397165298461, 0.77029727397159, 0.77318650484085, 0.776064945942412, 0.778932750225067, 0.781790064808426, 0.784636974334716, 0.787473583646825, 0.790300011634826, 0.792803950958807, 0.795300006866455, 0.79780392148697, 0.800300002098083, 0.802803892322847, 0.805299997329711, 0.807803863460723, 0.81029999256134, 0.812803834895026, 0.815299987792968, 0.817803806620319, 0.820299983024597, 0.822803778631297, 0.825299978256225, 0.827803750922782, 0.830299973487854, 0.832803753381377, 0.835300028324127, 0.837803755931569, 0.840300023555755, 0.842803729034748, 0.845300018787384, 0.847803702398935, 0.850300014019012, 0.852803676019539, 0.85530000925064, 0.857803649892077, 0.860300004482269, 0.862803624012168, 0.865299999713897];

export const cpmAt = (level: number) => CPMS[Math.round((level - 1) * 2)];

export function calcCP(base: Stats, ivs: Stats, level: number): number {
  const cpm = cpmAt(level);
  const cp = Math.floor(((base.atk + ivs.atk) * Math.sqrt(base.def + ivs.def) * Math.sqrt(base.hp + ivs.hp) * cpm * cpm) / 10);
  return Math.max(10, cp);
}

export function calcStats(base: Stats, ivs: Stats, level: number): Stats {
  const cpm = cpmAt(level);
  return {
    atk: (base.atk + ivs.atk) * cpm,
    def: (base.def + ivs.def) * cpm,
    hp: Math.max(10, Math.floor((base.hp + ivs.hp) * cpm)),
  };
}

export type IVResult = {
  ivs: Stats;
  level: number;
  cp: number;
  stats: Stats;
  product: number;
  rank: number;
  /** % del stat product respecto al rank 1 */
  pct: number;
};

/** Nivel más alto (≤ maxLevel) cuyo CP no supera el límite. null si ni a nivel 1 entra. */
export function bestLevelUnderCap(base: Stats, ivs: Stats, cpCap: number, maxLevel: number): number | null {
  if (cpCap >= 10000) return maxLevel;
  let best: number | null = null;
  for (let lvl = 1; lvl <= maxLevel; lvl += 0.5) {
    if (calcCP(base, ivs, lvl) <= cpCap) best = lvl;
    else break;
  }
  return best;
}

/**
 * Calcula y ordena las 4096 combinaciones de IV por stat product
 * (ataque × defensa × PS) al máximo nivel posible dentro del límite de CP.
 */
export function rankAllIVs(base: Stats, cpCap: number, maxLevel = 50, minIV = 0): IVResult[] {
  const results: Omit<IVResult, 'rank' | 'pct'>[] = [];
  for (let a = minIV; a <= 15; a++)
    for (let d = minIV; d <= 15; d++)
      for (let h = minIV; h <= 15; h++) {
        const ivs = { atk: a, def: d, hp: h };
        const level = bestLevelUnderCap(base, ivs, cpCap, maxLevel);
        if (level === null) continue;
        const stats = calcStats(base, ivs, level);
        results.push({ ivs, level, cp: calcCP(base, ivs, level), stats, product: stats.atk * stats.def * stats.hp });
      }
  results.sort((x, y) => y.product - x.product || y.stats.atk - x.stats.atk);
  const top = results[0]?.product ?? 1;
  return results.map((r, i) => ({ ...r, rank: i + 1, pct: (r.product / top) * 100 }));
}

/** Mínimo IV según el origen del Pokémon (intercambio, raid, etc.). */
export const IV_FLOORS: { label: string; value: number }[] = [
  { label: 'Salvaje (0)', value: 0 },
  { label: 'Intercambio amigo (1)', value: 1 },
  { label: 'Intercambio gran amigo / Purificado (2)', value: 2 },
  { label: 'Intercambio ultra amigo (3)', value: 3 },
  { label: 'Potenciado por clima (4)', value: 4 },
  { label: 'Intercambio mejor amigo (5)', value: 5 },
  { label: 'Raid / Huevo / Investigación (10)', value: 10 },
  { label: 'Suertudo (12)', value: 12 },
];

// Efectividad de tipos en Pokémon GO: 1.6 súper eficaz, 0.625 poco eficaz, 0.390625 "inmune".
export const TYPES = [
  'normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'poison', 'ground',
  'flying', 'psychic', 'bug', 'rock', 'ghost', 'dragon', 'dark', 'steel', 'fairy',
] as const;

export const TYPE_ES: Record<string, string> = {
  normal: 'Normal', fire: 'Fuego', water: 'Agua', electric: 'Eléctrico', grass: 'Planta', ice: 'Hielo',
  fighting: 'Lucha', poison: 'Veneno', ground: 'Tierra', flying: 'Volador', psychic: 'Psíquico', bug: 'Bicho',
  rock: 'Roca', ghost: 'Fantasma', dragon: 'Dragón', dark: 'Siniestro', steel: 'Acero', fairy: 'Hada',
};

// atacante -> { defensor: multiplicador base del juego principal (2, 0.5, 0) }
const CHART: Record<string, Record<string, number>> = {
  normal: { rock: 0.5, ghost: 0, steel: 0.5 },
  fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
  water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
  electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
  grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
  ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
  fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
  poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
  ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
  flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
  psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
  bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
  rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
  ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
  dragon: { dragon: 2, steel: 0.5, fairy: 0 },
  dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
  steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
  fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
};

const GO_MULT: Record<number, number> = { 2: 1.6, 1: 1, 0.5: 0.625, 0: 0.390625 };

export function effectiveness(attackType: string, defenderTypes: string[]): number {
  return defenderTypes.reduce((acc, t) => acc * GO_MULT[CHART[attackType]?.[t] ?? 1], 1);
}

/** Para cada tipo atacante: cuántos miembros son débiles / resistentes. */
export function teamDefense(teamTypes: string[][]) {
  return TYPES.map((atk) => {
    const mults = teamTypes.map((t) => effectiveness(atk, t));
    return {
      type: atk,
      weak: mults.filter((m) => m > 1).length,
      resist: mults.filter((m) => m < 1).length,
    };
  });
}

/** Para cada tipo defensor: si algún movimiento del equipo le pega súper eficaz. */
export function teamOffense(moveTypes: string[]) {
  return TYPES.map((def) => ({
    type: def,
    covered: moveTypes.some((mt) => effectiveness(mt, [def]) > 1),
  }));
}

/** Multiplicador de un tipo atacante contra UN tipo defensor, en GO. */
export const goMult = (attackType: string, defenderType: string) => GO_MULT[CHART[attackType]?.[defenderType] ?? 1];
/** Valor en los juegos principales (2, 0.5, 0): sirve para explicar las "inmunidades". */
export const baseMult = (attackType: string, defenderType: string) => CHART[attackType]?.[defenderType] ?? 1;

export type Matchup = { atk: string; mult: number; parts: { def: string; mult: number; immune: boolean }[] };

/** Para cada tipo atacante: multiplicador total contra la combinación y de dónde sale. */
export function defensiveMatchups(defTypes: string[]): Matchup[] {
  return TYPES.map((atk) => ({
    atk,
    mult: effectiveness(atk, defTypes),
    parts: defTypes.map((def) => ({ def, mult: goMult(atk, def), immune: baseMult(atk, def) === 0 })),
  }));
}

/** Categorías de multiplicador, de más a menos daño recibido. */
export const MULT_GROUPS = [
  { min: 2.5, label: 'Doble debilidad', kind: 'weak' },
  { min: 1.5, max: 2.5, label: 'Débil', kind: 'weak' },
  { min: 0.6, max: 0.7, label: 'Resiste', kind: 'resist' },
  { min: 0.35, max: 0.4, label: 'Resiste mucho', kind: 'resist' },
  { min: 0, max: 0.3, label: 'Resistencia extrema', kind: 'resist' },
] as const;

export const fmtMult = (m: number) => `×${m >= 1 ? m.toFixed(2).replace(/0$/, '') : m.toFixed(3).replace(/0+$/, '')}`;

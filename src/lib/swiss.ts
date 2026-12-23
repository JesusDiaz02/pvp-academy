/**
 * Formato suizo + fase final de eliminación directa, siguiendo el Manual de reglas de los torneos
 * de Play! Pokémon (revisión del 1 de septiembre de 2026), secciones 5.3 y 5.5, y la variante 4
 * (Campeonato de Pokémon GO de un día). Sin dependencias: se puede probar por separado.
 *
 * - Primera ronda al azar. Después se empareja por puntos (3 por victoria), sin repetir rival.
 * - Con número impar, un jugador recibe un pase: cuenta como victoria pero no en los desempates.
 * - Clasificación: puntos, % de victorias de los rivales, % de los rivales de los rivales y,
 *   si solo dos siguen empatados, el frente a frente.
 */

export type SPlayer = { uid: string; name: string };
export type SMatch = { round: number; a: string; b: string; winner: string | null; score?: string; bye?: boolean; stage?: string };
export type Rng = () => number;

/** Azar criptográfico (igual que la ruleta). */
export const secureRng: Rng = () => {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0] / 2 ** 32;
};

function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
const isSwiss = (m: SMatch) => m.stage !== 'final';

// ---------------------------------------------------------------- estructura del torneo

/** Rondas suizas recomendadas (tabla de la variante 4; para 2 o 3 jugadores, todos contra todos). */
export function recommendedRounds(n: number): number {
  if (n < 2) return 0;
  if (n <= 3) return n - 1;
  if (n <= 8) return 3;
  if (n <= 16) return 4;
  if (n <= 32) return 5;
  if (n <= 64) return 6;
  if (n <= 128) return 7;
  if (n <= 256) return 8;
  return n <= 409 ? 9 : 10;
}

/** Jugadores que pasan a la fase final: 4-7 ninguno, 8 la final, 9-16 Top 4, 17-226 Top 8, más, Top 16. */
export function recommendedCut(n: number): number {
  if (n < 8) return 0;
  if (n === 8) return 2;
  if (n <= 16) return 4;
  return n <= 226 ? 8 : 16;
}

// ---------------------------------------------------------------- clasificación

export type Row = {
  uid: string;
  name: string;
  wins: number; // incluye los pases
  losses: number;
  byes: number;
  points: number;
  /** % de victorias de los rivales (0 a 1). */
  owp: number;
  /** % de victorias de los rivales de los rivales (0 a 1). */
  oowp: number;
  /** Juegos ganados y perdidos (si se cargó el marcador). */
  gw: number;
  gl: number;
  /** Combates jugados de verdad (el pase no cuenta). */
  played: number;
  /** Ya no está inscrito: se conserva porque sus rivales jugaron contra él. */
  dropped: boolean;
  rank: number;
};

const EPS = 1e-9;
const eq = (a: number, b: number) => Math.abs(a - b) < EPS;
const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);

/** Rondas suizas en las que todos los combates ya tienen ganador. */
export function completedRounds(matches: SMatch[]): number {
  const byRound = new Map<number, SMatch[]>();
  for (const m of matches.filter(isSwiss)) byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]);
  return [...byRound.values()].filter((ms) => ms.every((m) => m.winner)).length;
}

/**
 * Clasificación de las rondas suizas. `names` da el nombre de quienes ya no están inscritos pero jugaron.
 */
export function swissStandings(players: SPlayer[], matches: SMatch[], names: Record<string, string> = {}): Row[] {
  const swiss = matches.filter(isSwiss);
  const active = new Set(players.map((p) => p.uid));
  const rows = new Map<string, Row & { winsNoBye: number; opps: string[] }>();
  const ensure = (uid: string) => {
    if (!rows.has(uid)) {
      const p = players.find((x) => x.uid === uid);
      rows.set(uid, { uid, name: p?.name ?? names[uid] ?? '?', wins: 0, losses: 0, byes: 0, points: 0, owp: 0, oowp: 0, gw: 0, gl: 0, played: 0, dropped: !active.has(uid), rank: 0, winsNoBye: 0, opps: [] });
    }
    return rows.get(uid)!;
  };
  for (const p of players) ensure(p.uid);

  for (const m of swiss) {
    if (m.bye) {
      const r = ensure(m.a);
      if (m.winner) Object.assign(r, { wins: r.wins + 1, byes: r.byes + 1 });
      continue;
    }
    const A = ensure(m.a);
    const B = ensure(m.b);
    if (!m.winner) continue;
    const [gw, gl] = /^(\d)-(\d)$/.test(m.score ?? '') ? m.score!.split('-').map(Number) : [0, 0];
    const W = m.winner === m.a ? A : B;
    const L = m.winner === m.a ? B : A;
    Object.assign(W, { wins: W.wins + 1, winsNoBye: W.winsNoBye + 1, gw: W.gw + gw, gl: W.gl + gl });
    Object.assign(L, { losses: L.losses + 1, gw: L.gw + gl, gl: L.gl + gw });
    A.played++;
    B.played++;
    A.opps.push(m.b);
    B.opps.push(m.a);
  }

  // % de victorias de un rival para los desempates. La ronda del pase no se incluye: ni como victoria ni como ronda
  // jugada (así lo calcula el programa oficial de Play! Pokémon: victorias reales / combates reales, mínimo 25 %;
  // máximo 75 % si se retiró).
  const wp = (r: Row & { winsNoBye: number }) => clamp(r.winsNoBye / Math.max(r.played, 1), 0.25, r.dropped ? 0.75 : 1);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
  for (const r of rows.values()) r.points = r.wins * 3;
  for (const r of rows.values()) r.owp = avg(r.opps.map((o) => wp(rows.get(o)!)));
  for (const r of rows.values()) r.oowp = avg(r.opps.map((o) => rows.get(o)!.owp));

  const list = [...rows.values()].sort(
    (a, b) => b.points - a.points || (eq(a.owp, b.owp) ? 0 : b.owp - a.owp) || (eq(a.oowp, b.oowp) ? 0 : b.oowp - a.oowp) || a.name.localeCompare(b.name),
  );

  // Si solo dos siguen empatados y ya jugaron entre ellos, el ganador de ese encuentro va primero
  const tied = (a: Row, b: Row) => a.points === b.points && eq(a.owp, b.owp) && eq(a.oowp, b.oowp);
  for (let i = 0; i < list.length; ) {
    let j = i + 1;
    while (j < list.length && tied(list[i], list[j])) j++;
    if (j - i === 2) {
      const [x, y] = [list[i], list[i + 1]];
      const h2h = swiss.find((m) => !m.bye && m.winner && key(m.a, m.b) === key(x.uid, y.uid));
      if (h2h?.winner === y.uid) [list[i], list[i + 1]] = [y, x];
    }
    i = j;
  }
  return list.map(({ winsNoBye: _w, opps: _o, ...r }, i) => ({ ...r, rank: i + 1 }));
}

// ---------------------------------------------------------------- emparejamientos

export type Pairing = { pairs: [string, string][]; bye?: string; /** Parejas que ya habían jugado (solo si no hubo otra forma). */ rematches: number };

/**
 * Empareja la ronda `round` (≥ 1) con los `players` inscritos y los combates anteriores.
 * Ronda 1: al azar. Siguientes: por puntos, sin repetir rival; si no es posible, repite lo mínimo.
 */
export function pairRound(players: SPlayer[], matches: SMatch[], round: number, rng: Rng = secureRng): Pairing {
  const prev = matches.filter((m) => isSwiss(m) && m.round < round);
  const played = new Set<string>();
  const points = new Map<string, number>(players.map((p) => [p.uid, 0]));
  const hadBye = new Set<string>();
  for (const m of prev) {
    if (m.bye) {
      hadBye.add(m.a);
      if (m.winner) points.set(m.a, (points.get(m.a) ?? 0) + 3);
      continue;
    }
    played.add(key(m.a, m.b));
    if (m.winner) points.set(m.winner, (points.get(m.winner) ?? 0) + 3);
  }
  const pts = (u: string) => points.get(u) ?? 0;
  // Orden: más puntos primero; al azar dentro del mismo grupo (el sort es estable)
  const order = shuffle(players.map((p) => p.uid), rng).sort((a, b) => pts(b) - pts(a));

  // Pase: el de menos puntos que aún no haya tenido uno
  const byeCandidates: (string | undefined)[] = order.length % 2 === 1 ? [...order].sort((a, b) => Number(hadBye.has(a)) - Number(hadBye.has(b)) || pts(a) - pts(b)) : [undefined];

  const attempt = (allowRematch: boolean): Pairing | null => {
    for (const bye of byeCandidates) {
      const rest = order.filter((u) => u !== bye);
      let budget = 200_000;
      const solve = (list: string[]): [string, string][] | null => {
        if (!list.length) return [];
        if (--budget < 0) return null;
        const [first, ...others] = list;
        // Primero los que no ha enfrentado; si se permite repetir, al final los que sí
        const idx = others.map((_, i) => i).filter((i) => !played.has(key(first, others[i])));
        const rep = allowRematch ? others.map((_, i) => i).filter((i) => played.has(key(first, others[i]))) : [];
        for (const i of [...idx, ...rep]) {
          const sub = solve([...others.slice(0, i), ...others.slice(i + 1)]);
          if (sub) return [[first, others[i]], ...sub];
        }
        return null;
      };
      const pairs = solve(rest);
      if (pairs) return { pairs, bye, rematches: pairs.filter(([a, b]) => played.has(key(a, b))).length };
    }
    return null;
  };
  const result = attempt(false) ?? attempt(true);
  if (!result) throw new Error('No se pudo emparejar la ronda.');
  return result;
}

// ---------------------------------------------------------------- fase final (eliminación directa)

/** Orden de siembra de una llave de `k` jugadores: [1,8,4,5,2,7,3,6] para k = 8 (parejas consecutivas). */
export function seedOrder(k: number): number[] {
  let order = [1, 2];
  for (let size = 4; size <= k; size *= 2) order = order.flatMap((x) => [x, size + 1 - x]);
  return order;
}

export type CutMatch = { a: string; b: string; slot: number };

/** Primera ronda de la fase final: el 1.º contra el último, etc. `ranked` = los clasificados, de mejor a peor. */
export function firstCutRound(ranked: string[]): CutMatch[] {
  const order = seedOrder(ranked.length);
  const out: CutMatch[] = [];
  for (let i = 0; i < order.length; i += 2) out.push({ a: ranked[order[i] - 1], b: ranked[order[i + 1] - 1], slot: i / 2 });
  return out;
}

/** Siguiente ronda: los ganadores de las casillas 0 y 1 se enfrentan, luego 2 y 3, etc. */
export function nextCutRound(prev: { slot: number; winner: string }[]): CutMatch[] {
  const sorted = [...prev].sort((x, y) => x.slot - y.slot);
  const out: CutMatch[] = [];
  for (let i = 0; i < sorted.length; i += 2) out.push({ a: sorted[i].winner, b: sorted[i + 1].winner, slot: i / 2 });
  return out;
}

/** Nombre de una ronda de la fase final según cuántos jugadores quedan. */
export const cutRoundLabel = (remaining: number) =>
  remaining === 2 ? 'Final' : remaining === 4 ? 'Semifinal' : remaining === 8 ? 'Cuartos de final' : remaining === 16 ? 'Octavos de final' : `Ronda de ${remaining}`;

/** Cantidad de rondas de eliminación para una llave de `k`. */
export const cutRounds = (k: number) => (k >= 2 ? Math.round(Math.log2(k)) : 0);

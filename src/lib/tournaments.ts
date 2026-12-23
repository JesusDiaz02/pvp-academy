import { addDoc, collection, deleteDoc, deleteField, doc, getDocs, setDoc, updateDoc, writeBatch, type DocumentReference } from 'firebase/firestore';
import { db } from './firebase';
import { useSnap } from './live';
import { recommendedCut, recommendedRounds, type Pairing } from './swiss';
import type { Team, TeamMember } from './types';

/**
 * Torneos del grupo. Estructura en Firestore:
 *   tournaments/{tid}                datos del torneo (solo coaches escriben)
 *   tournaments/{tid}/players/{uid}  inscritos: solo el nombre (lo ve todo el grupo)
 *   tournaments/{tid}/entries/{uid}  equipo inscrito (copia); los demás lo ven solo cuando el torneo empieza
 *   tournaments/{tid}/matches/{mid}  combates que arma el coach; los jugadores reportan quién ganó
 */
export type TournamentStatus = 'inscripcion' | 'en_curso' | 'terminado';
export const STATUS_ES: Record<TournamentStatus, string> = { inscripcion: 'Inscripción abierta', en_curso: 'En curso', terminado: 'Terminado' };

/** manual: el coach arma los combates. suizo: la app empareja las rondas y arma la fase final (ver src/lib/swiss.ts). */
export type TournamentFormat = 'manual' | 'suizo';
export type SwissConfig = { /** Rondas suizas. */ rounds: number; /** Jugadores que pasan a la fase final (0, 2, 4, 8 o 16). */ cut: number };
export type Tournament = {
  id: string;
  name: string;
  leagueId: string;
  status: TournamentStatus;
  notes?: string;
  createdBy: string;
  createdAt: number;
  raffle?: Raffle;
  /** Torneos anteriores no lo tienen: son manuales. */
  format?: TournamentFormat;
  swiss?: SwissConfig;
  /**
   * Torneo manual: participante que se usó de relleno para el pase (cuando eran impares). Sus combates cuentan como
   * pases para el otro jugador y él no sale en la tabla ni en los desempates.
   */
  byeUid?: string;
};

/**
 * Sorteo de premios del torneo (lo maneja el coach; todos lo ven en vivo).
 * pool = quiénes entran; prizes = premios en orden; spin = último giro (para animarlo igual en todos lados).
 */
export type RaffleWinner = { uid: string; name: string; prize: string; at: number };
export type Raffle = {
  pool: string[];
  prizes: string[];
  unique: boolean;
  winners: RaffleWinner[];
  spin?: { id: string; pool: string[]; names: Record<string, string>; winner: string; prize: string; at: number };
};
export const emptyRaffle = (): Raffle => ({ pool: [], prizes: [], unique: true, winners: [] });
export type Player = { uid: string; name: string; at: number };
export type Entry = { uid: string; name: string; trainerCode?: string; teamId: string; teamName: string; leagueId: string; members: TeamMember[]; at: number };
export type Match = {
  id: string;
  round: number;
  a: string;
  b: string;
  aName: string;
  bName: string;
  winner: string | null;
  score: string;
  reportedBy?: string;
  reportedAt?: number;
  createdAt: number;
  /** Solo en torneos suizos: ronda suiza o fase final. */
  stage?: 'suizo' | 'final';
  /** Pase automático (a gana sin rival; b queda vacío). */
  bye?: boolean;
  /** Casilla de la llave en la fase final (los ganadores de 0 y 1 se enfrentan, luego 2 y 3…). */
  slot?: number;
  /** "Semifinal", "Final"… */
  label?: string;
};

const tRef = (tid: string) => doc(db!, 'tournaments', tid);
const sub = (tid: string, name: string) => collection(db!, 'tournaments', tid, name);
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)); // Firestore no acepta undefined

// ---------- Escrituras ----------

export async function createTournament(t: Omit<Tournament, 'id' | 'status' | 'createdAt' | 'swiss' | 'raffle'>) {
  const ref = doc(collection(db!, 'tournaments'));
  await setDoc(ref, clean({ ...t, status: 'inscripcion', createdAt: Date.now() }));
  return ref.id;
}

export const setStatus = (tid: string, status: TournamentStatus) => updateDoc(tRef(tid), { status });

/** Inicia un torneo suizo con las rondas y la fase final recomendadas para ese número de jugadores. */
export const startSwiss = (tid: string, players: number) =>
  updateDoc(tRef(tid), { status: 'en_curso', swiss: { rounds: recommendedRounds(players), cut: recommendedCut(players) } satisfies SwissConfig });

/** Cambia rondas y fase final (solo antes de generar la primera ronda). */
export const saveSwissConfig = (tid: string, cfg: SwissConfig) => updateDoc(tRef(tid), { swiss: cfg });

type NewMatch = Pick<Match, 'a' | 'b' | 'aName' | 'bName'> & Partial<Pick<Match, 'bye' | 'slot' | 'winner'>>;

/** Crea los combates de una ronda de una sola vez (suiza o de la fase final). */
export async function addRound(tid: string, round: number, stage: 'suizo' | 'final', matches: NewMatch[], label?: string) {
  const b = writeBatch(db!);
  const now = Date.now();
  matches.forEach((m, i) => {
    b.set(doc(sub(tid, 'matches')), clean({ round, stage, a: m.a, b: m.b, aName: m.aName, bName: m.bName, winner: m.winner ?? null, score: '', bye: m.bye, slot: m.slot, label, createdAt: now + i }));
  });
  await b.commit();
}

/** Borra todos los combates de una ronda (para rehacer el emparejamiento). */
export async function deleteRound(tid: string, matchIds: string[]) {
  const b = writeBatch(db!);
  matchIds.forEach((id) => b.delete(doc(sub(tid, 'matches'), id)));
  await b.commit();
}

/** Resultado de `pairRound` convertido a combates con nombres. */
export function pairingToMatches(p: Pairing, name: (uid: string) => string): NewMatch[] {
  const out: NewMatch[] = p.pairs.map(([a, b]) => ({ a, b, aName: name(a), bName: name(b) }));
  if (p.bye) out.push({ a: p.bye, b: '', aName: name(p.bye), bName: 'Pase', bye: true, winner: p.bye });
  return out;
}

/** Borra el torneo con todo lo de adentro (Firestore no borra subcolecciones solo). */
export async function deleteTournament(tid: string) {
  const refs: DocumentReference[] = [];
  for (const name of ['players', 'entries', 'matches']) (await getDocs(sub(tid, name))).forEach((d) => refs.push(d.ref));
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db!);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
  await deleteDoc(tRef(tid));
}

/** Inscribe (o reinscribe) una copia del equipo: si después editas el equipo, el inscrito no cambia. */
export async function register(tid: string, uid: string, name: string, team: Team, trainerCode?: string) {
  const now = Date.now();
  const b = writeBatch(db!);
  b.set(doc(sub(tid, 'players'), uid), { uid, name, at: now });
  // El código va con el equipo: solo lo ven los rivales cuando empieza el torneo.
  b.set(doc(sub(tid, 'entries'), uid), clean({ uid, name, trainerCode, teamId: team.id, teamName: team.name, leagueId: team.leagueId, members: team.members, at: now }));
  await b.commit();
}

/** Retira a un jugador (él mismo durante la inscripción, o un coach en cualquier momento). */
export async function withdraw(tid: string, uid: string) {
  const b = writeBatch(db!);
  b.delete(doc(sub(tid, 'entries'), uid));
  b.delete(doc(sub(tid, 'players'), uid));
  await b.commit();
}

/** Agrega un combate a mano. Con `bye`, es un pase automático para `a`: gana sin rival (no hace falta un participante de relleno). */
export const addMatch = (tid: string, m: Pick<Match, 'round' | 'a' | 'b' | 'aName' | 'bName'> & { bye?: boolean }) =>
  addDoc(sub(tid, 'matches'), clean({ ...m, winner: m.bye ? m.a : null, score: '', createdAt: Date.now() }));

/** Marca (o desmarca con null) a un participante como el relleno que se usó para el pase. */
export const setByePlaceholder = (tid: string, uid: string | null) => updateDoc(tRef(tid), { byeUid: uid ?? deleteField() });

/**
 * Convierte los combates contra el participante de relleno en pases para su rival, para mostrarlos y
 * calcular la clasificación como en el programa oficial. No modifica lo guardado.
 */
export function normalizeMatches(t: Pick<Tournament, 'byeUid'>, matches: Match[]): Match[] {
  const f = t.byeUid;
  if (!f) return matches;
  return matches.map((m) => {
    if (m.bye || (m.a !== f && m.b !== f)) return m;
    const other = m.a === f ? m.b : m.a;
    const otherName = m.a === f ? m.bName : m.aName;
    return { ...m, a: other, aName: otherName, b: '', bName: 'Pase', bye: true, winner: other, score: '' };
  });
}

/** Guarda la configuración del sorteo (quiénes entran, premios, sin repetir). */
export const saveRaffle = (tid: string, r: Raffle) => updateDoc(tRef(tid), { raffle: clean(r) });

/** Número aleatorio uniforme en [0, n) con azar criptográfico. */
function fairIndex(n: number) {
  const max = Math.floor(0x100000000 / n) * n; // evita sesgo de módulo
  const buf = new Uint32Array(1);
  do crypto.getRandomValues(buf);
  while (buf[0] >= max);
  return buf[0] % n;
}

/** Candidatos que pueden salir ahora (sin los ganadores previos si es "sin repetir"). */
export const raffleCandidates = (r: Raffle) => (r.unique ? r.pool.filter((u) => !r.winners.some((w) => w.uid === u)) : r.pool);

/** Gira la ruleta: elige ganador, le asigna el siguiente premio y lo guarda (todos lo ven girar). */
export async function spinRaffle(tid: string, r: Raffle, names: Record<string, string>) {
  const pool = raffleCandidates(r);
  if (!pool.length) throw new Error('No quedan participantes en la ruleta.');
  const winner = pool[fairIndex(pool.length)];
  const prize = r.prizes[r.winners.length] ?? `Premio ${r.winners.length + 1}`;
  const at = Date.now();
  const next: Raffle = {
    ...r,
    winners: [...r.winners, { uid: winner, name: names[winner] ?? '?', prize, at }],
    spin: { id: `${at}-${winner}`, pool, names: Object.fromEntries(pool.map((u) => [u, names[u] ?? '?'])), winner, prize, at },
  };
  await saveRaffle(tid, next);
  return next;
}

export const deleteMatch = (tid: string, mid: string) => deleteDoc(doc(sub(tid, 'matches'), mid));

/** Reporta (o corrige / deshace con winner=null) el resultado de un combate. */
export const reportResult = (tid: string, mid: string, by: string, winner: string | null, score: string) =>
  updateDoc(doc(sub(tid, 'matches'), mid), { winner, score: winner ? score : '', reportedBy: by, reportedAt: Date.now() });

// ---------- Lecturas en vivo ----------

export function useTournaments() {
  const r = useSnap(() => collection(db!, 'tournaments'), [], (id, d) => ({ ...(d as Omit<Tournament, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.createdAt - a.createdAt) ?? null };
}

export function useTournament(tid: string) {
  const r = useSnap(() => tRef(tid), [tid], (id, d) => ({ ...(d as Omit<Tournament, 'id'>), id }));
  return { ...r, data: r.data ? (r.data[0] ?? undefined) : null };
}

export const usePlayers = (tid: string) => useSnap(() => sub(tid, 'players'), [tid], (_id, d) => d as Player);

export function useMatches(tid: string) {
  const r = useSnap(() => sub(tid, 'matches'), [tid], (id, d) => ({ ...(d as Omit<Match, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => a.round - b.round || a.createdAt - b.createdAt) ?? null };
}

/** Equipos inscritos que el usuario puede ver: todos (si puede) o solo el suyo. */
export const useEntries = (tid: string, uid: string | undefined, all: boolean) =>
  useSnap(() => (all ? sub(tid, 'entries') : uid ? doc(sub(tid, 'entries'), uid) : null), [tid, uid, all], (_id, d) => d as Entry);

import { useEffect, useState } from 'react';
import { addDoc, collection, deleteDoc, doc, getDocs, onSnapshot, setDoc, updateDoc, writeBatch, type DocumentReference, type Query } from 'firebase/firestore';
import { db } from './firebase';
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

export type Tournament = { id: string; name: string; leagueId: string; status: TournamentStatus; notes?: string; createdBy: string; createdAt: number; raffle?: Raffle };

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
export type Match = { id: string; round: number; a: string; b: string; aName: string; bName: string; winner: string | null; score: string; reportedBy?: string; reportedAt?: number; createdAt: number };

const tRef = (tid: string) => doc(db!, 'tournaments', tid);
const sub = (tid: string, name: string) => collection(db!, 'tournaments', tid, name);
const clean = <T,>(o: T): T => JSON.parse(JSON.stringify(o)); // Firestore no acepta undefined

// ---------- Escrituras ----------

export async function createTournament(t: Omit<Tournament, 'id' | 'status' | 'createdAt'>) {
  const ref = doc(collection(db!, 'tournaments'));
  await setDoc(ref, clean({ ...t, status: 'inscripcion', createdAt: Date.now() }));
  return ref.id;
}

export const setStatus = (tid: string, status: TournamentStatus) => updateDoc(tRef(tid), { status });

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

export const addMatch = (tid: string, m: Pick<Match, 'round' | 'a' | 'b' | 'aName' | 'bName'>) =>
  addDoc(sub(tid, 'matches'), { ...m, winner: null, score: '', createdAt: Date.now() });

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

function useSnap<T>(make: () => Query | DocumentReference | null, deps: unknown[], map: (id: string, d: Record<string, unknown>) => T) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const target = db ? make() : null;
    if (!target) return;
    setData(null);
    setError(undefined);
    const onErr = (e: Error) => setError(e.message);
    if (target.type === 'document') {
      return onSnapshot(target as DocumentReference, (d) => setData(d.exists() ? [map(d.id, d.data())] : []), onErr);
    }
    return onSnapshot(target as Query, (s) => setData(s.docs.map((d) => map(d.id, d.data()))), onErr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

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

/** Tabla: victorias, derrotas y juegos a favor/en contra (si se cargó el marcador, p. ej. "2-1"). */
export function standings(players: Player[], matches: Match[]) {
  const row = new Map(players.map((p) => [p.uid, { uid: p.uid, name: p.name, w: 0, l: 0, gf: 0, ga: 0 }]));
  for (const m of matches) {
    if (!m.winner) continue;
    const loser = m.winner === m.a ? m.b : m.a;
    const [gw, gl] = /^(\d)-(\d)$/.test(m.score) ? m.score.split('-').map(Number) : [0, 0];
    const W = row.get(m.winner);
    const L = row.get(loser);
    if (W) Object.assign(W, { w: W.w + 1, gf: W.gf + gw, ga: W.ga + gl });
    if (L) Object.assign(L, { l: L.l + 1, gf: L.gf + gl, ga: L.ga + gw });
  }
  return [...row.values()].sort((a, b) => b.w - a.w || a.l - b.l || b.gf - b.ga - (a.gf - a.ga) || a.name.localeCompare(b.name));
}

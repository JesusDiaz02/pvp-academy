import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { useAuth } from './auth';
import { db } from './firebase';
import type { Team } from './types';

const LS_KEY = 'pvp-academy.teams';
const lsRead = (): Team[] => JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
const lsWrite = (t: Team[]) => {
  localStorage.setItem(LS_KEY, JSON.stringify(t));
  window.dispatchEvent(new Event('teams-changed'));
};

export const newTeamId = () => crypto.randomUUID();

/** Campos que solo escribe el coach (las reglas no dejan que el dueño los toque). */
const COACH_FIELDS = ['coachNotes', 'coachName', 'coachAt'] as const;

export async function saveTeam(team: Team) {
  const t = { ...team, updatedAt: Date.now() };
  if (db) {
    // Sin los campos del coach + merge: así guardar el equipo nunca pisa su comentario.
    const data: Record<string, unknown> = JSON.parse(JSON.stringify(t)); // Firestore no acepta undefined
    for (const f of COACH_FIELDS) delete data[f];
    await setDoc(doc(db, 'teams', t.id), data, { merge: true });
  } else {
    lsWrite([...lsRead().filter((x) => x.id !== t.id), t]);
  }
}

export async function saveCoachNotes(id: string, coachNotes: string, coachName: string) {
  const patch = { coachNotes, coachName, coachAt: Date.now() };
  if (db) await updateDoc(doc(db, 'teams', id), patch);
  else lsWrite(lsRead().map((x) => (x.id === id ? { ...x, ...patch } : x)));
}

export async function deleteTeam(id: string) {
  if (db) await deleteDoc(doc(db, 'teams', id));
  else lsWrite(lsRead().filter((x) => x.id !== id));
}

/**
 * Equipos visibles para el usuario, más recientes primero: un coach ve los de
 * todos; un alumno solo los suyos (las reglas de Firestore lo exigen así).
 * Los equipos de otros alumnos solo se ven dentro de un torneo iniciado.
 */
export function useAllTeams() {
  const { user, isAdmin } = useAuth();
  const uid = user?.uid;
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (db) {
      if (!uid) return;
      setTeams(null);
      const q = isAdmin ? collection(db, 'teams') : query(collection(db, 'teams'), where('ownerId', '==', uid));
      return onSnapshot(
        q,
        (snap) => setTeams(snap.docs.map((d) => d.data() as Team).sort((a, b) => b.updatedAt - a.updatedAt)),
        (e) => setError(e.message),
      );
    }
    const load = () => setTeams(lsRead().sort((a, b) => b.updatedAt - a.updatedAt));
    load();
    window.addEventListener('teams-changed', load);
    return () => window.removeEventListener('teams-changed', load);
  }, [uid, isAdmin]);
  return { teams, error };
}

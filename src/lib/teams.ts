import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, orderBy, query, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { Team } from './types';

const LS_KEY = 'pvp-academy.teams';
const lsRead = (): Team[] => JSON.parse(localStorage.getItem(LS_KEY) ?? '[]');
const lsWrite = (t: Team[]) => {
  localStorage.setItem(LS_KEY, JSON.stringify(t));
  window.dispatchEvent(new Event('teams-changed'));
};

export const newTeamId = () => crypto.randomUUID();

export async function saveTeam(team: Team) {
  const t = { ...team, updatedAt: Date.now() };
  if (db) {
    // Firestore no acepta undefined
    await setDoc(doc(db, 'teams', t.id), JSON.parse(JSON.stringify(t)));
  } else {
    lsWrite([...lsRead().filter((x) => x.id !== t.id), t]);
  }
}

export async function deleteTeam(id: string) {
  if (db) await deleteDoc(doc(db, 'teams', id));
  else lsWrite(lsRead().filter((x) => x.id !== id));
}

/** Todos los equipos del grupo, más recientes primero. */
export function useAllTeams() {
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (db) {
      const q = query(collection(db, 'teams'), orderBy('updatedAt', 'desc'));
      return onSnapshot(
        q,
        (snap) => setTeams(snap.docs.map((d) => d.data() as Team)),
        (e) => setError(e.message),
      );
    }
    const load = () => setTeams(lsRead().sort((a, b) => b.updatedAt - a.updatedAt));
    load();
    window.addEventListener('teams-changed', load);
    return () => window.removeEventListener('teams-changed', load);
  }, []);
  return { teams, error };
}

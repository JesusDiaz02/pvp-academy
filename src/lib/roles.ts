import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Coach principal (Jesús). Es el único que nombra o quita coaches y nadie puede
 * quitarle el rol. El mismo ID está fijo en firestore.rules, que es lo que de
 * verdad lo protege; este valor solo sirve para mostrar la interfaz correcta.
 */
export const OWNER_UID = 'qsp7cmINILQWefLZ6ZavUcBIQYB2';

export type Profile = { uid: string; name: string; email?: string; photo?: string; lastLogin?: number };
export type Coach = { uid: string; name?: string; grantedAt?: number };

/** Perfil público dentro del grupo; cada usuario escribe el suyo al iniciar sesión. */
export async function saveProfile(p: Profile) {
  if (!db) return;
  await setDoc(doc(db, 'users', p.uid), JSON.parse(JSON.stringify({ ...p, lastLogin: Date.now() })), { merge: true });
}

/** Solo el coach principal puede llamarla con éxito (lo exigen las reglas). */
export async function setCoach(uid: string, name: string, on: boolean) {
  if (!db) return;
  if (on) await setDoc(doc(db, 'admins', uid), { name, grantedAt: Date.now() });
  else await deleteDoc(doc(db, 'admins', uid));
}

function useCollection<T>(name: string, map: (id: string, data: Record<string, unknown>) => T) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    if (!db) return;
    return onSnapshot(
      collection(db, name),
      (snap) => setItems(snap.docs.map((d) => map(d.id, d.data()))),
      (e) => setError(e.message),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name]);
  return { items, error };
}

export const useProfiles = () => useCollection<Profile>('users', (uid, d) => ({ ...(d as Omit<Profile, 'uid'>), uid }));
export const useCoaches = () => useCollection<Coach>('admins', (uid, d) => ({ ...(d as Omit<Coach, 'uid'>), uid }));

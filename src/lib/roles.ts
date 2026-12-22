import { useEffect, useState } from 'react';
import { collection, deleteDoc, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Coach principal (Jesús). Es el único que nombra o quita coaches y nadie puede
 * quitarle el rol. El mismo ID está fijo en firestore.rules, que es lo que de
 * verdad lo protege; este valor solo sirve para mostrar la interfaz correcta.
 */
export const OWNER_UID = 'qsp7cmINILQWefLZ6ZavUcBIQYB2';

/** name = nombre de la cuenta (Google/correo); nickname y trainerCode = datos de Pokémon GO. */
export type Profile = { uid: string; name: string; email?: string; photo?: string; lastLogin?: number; nickname?: string; trainerCode?: string };

/** Nickname de Pokémon GO: solo letras y números, hasta 15 (igual que en el juego). */
export const NICK_RE = /^[A-Za-z0-9]{1,15}$/;
/** Código de entrenador: 12 dígitos (se guarda sin espacios). */
export const codeDigits = (s: string) => s.replace(/\D/g, '').slice(0, 12);
export const formatCode = (s?: string) => (s ? codeDigits(s).replace(/(\d{4})(?=\d)/g, '$1 ') : '');
export const validCode = (s: string) => codeDigits(s).length === 12;
export const trainerValid = (nickname: string, code: string) => NICK_RE.test(nickname) && validCode(code);

export async function saveTrainerInfo(uid: string, nickname: string, trainerCode: string) {
  if (!db) return;
  await setDoc(doc(db, 'users', uid), { nickname: nickname.trim(), trainerCode: codeDigits(trainerCode) }, { merge: true });
}
export type Coach = { uid: string; name?: string; grantedAt?: number };

/** Solo el coach principal puede llamarla con éxito (lo exigen las reglas). */
export async function setTeacher(uid: string, name: string, on: boolean) {
  if (!db) return;
  if (on) await setDoc(doc(db, 'teachers', uid), { name, grantedAt: Date.now() });
  else await deleteDoc(doc(db, 'teachers', uid));
}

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
export const useTeachers = () => useCollection<Coach>('teachers', (uid, d) => ({ ...(d as Omit<Coach, 'uid'>), uid }));
export const useCoaches = () => useCollection<Coach>('admins', (uid, d) => ({ ...(d as Omit<Coach, 'uid'>), uid }));

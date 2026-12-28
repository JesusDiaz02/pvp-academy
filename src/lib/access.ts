import { collection, doc, getDocs, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { useSnap } from './live';

/**
 * Pre-registro: cada cuenta nueva queda "pendiente" hasta que el coach la apruebe (access/{uid}).
 * Las reglas de Firestore bloquean todos los datos de la app a quien no esté aprobado.
 */
export type AccessStatus = 'pendiente' | 'aprobado' | 'rechazado';
export type AccessDoc = { uid: string; name: string; email?: string; status: AccessStatus; requestedAt: number; decidedBy?: string; decidedByName?: string; decidedAt?: number };
export const ACCESS_ES: Record<AccessStatus, string> = { pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado' };

const col = () => collection(db!, 'access');
const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

export const requestAccess = (u: { uid: string; name: string; email?: string }, previous?: AccessDoc | null) =>
  previous
    ? updateDoc(doc(col(), u.uid), { status: 'pendiente', requestedAt: Date.now() })
    : setDoc(doc(col(), u.uid), clean({ uid: u.uid, name: u.name, email: u.email, status: 'pendiente', requestedAt: Date.now() }));

export const decideAccess = (t: { uid: string }, status: AccessStatus, admin: { uid: string; name: string }) =>
  updateDoc(doc(col(), t.uid), { status, decidedBy: admin.uid, decidedByName: admin.name, decidedAt: Date.now() });

export const useAccessRequests = (enabled: boolean) => {
  const r = useSnap(() => (enabled ? col() : null), [enabled], (_id, d) => d as AccessDoc);
  return { ...r, data: r.data?.sort((a, b) => b.requestedAt - a.requestedAt) ?? null };
};

/** Aprueba de una vez a todos los usuarios que ya estaban en la app y todavía no tienen solicitud. Devuelve cuántos. */
export async function approveExisting(admin: { uid: string; name: string }) {
  const [users, acc] = await Promise.all([getDocs(collection(db!, 'users')), getDocs(col())]);
  const have = new Set(acc.docs.map((d) => d.id));
  const todo = users.docs.filter((u) => !have.has(u.id));
  const now = Date.now();
  for (let i = 0; i < todo.length; i += 400) {
    const b = writeBatch(db!);
    for (const u of todo.slice(i, i + 400)) {
      const d = u.data() as { name?: string; nickname?: string; email?: string };
      b.set(doc(col(), u.id), clean({ uid: u.id, name: d.nickname || d.name || 'Entrenador', email: d.email, status: 'aprobado', requestedAt: now, decidedBy: admin.uid, decidedByName: admin.name, decidedAt: now }));
    }
    await b.commit();
  }
  return todo.length;
}

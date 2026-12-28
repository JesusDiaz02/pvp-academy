import { collection, deleteDoc, doc, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { useSnap } from './live';
import { CODE_TTL_MS, CONSENT_VERSION, newCode, stampId, type MemberStatus, type Team } from './passport';

/**
 * Pasaporte Digital GoBaqSquad. Colecciones en Firestore:
 *   passportMembers/{uid}            solicitud/estado de cada usuario (aprueba el coach)
 *   passportEvents/{eid}             encuentros (los ve cualquier usuario con sesión)
 *   passportEvents/{eid}/codes/current   código temporal de asistencia (solo el personal lo lee)
 *   passportStamps/{eid_uid}         sello de asistencia (el miembro lo crea mostrando el código vigente)
 */
export type MemberDoc = {
  uid: string;
  name: string;
  status: MemberStatus;
  requestedAt: number;
  acceptedPrivacy: boolean;
  consentVersion: string;
  updatedAt: number;
  team?: Team;
  companion?: string;
  joinedAt?: number;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: number;
  withdrawnAt?: number;
};
export type EventDoc = { id: string; title: string; date: string; status: 'abierto' | 'cerrado'; createdAt: number; createdBy: string; place?: string };
export type StampDoc = { id: string; uid: string; eventId: string; name: string; at: number; via: 'codigo' | 'manual'; code?: string };

const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const one = <T,>(r: { data: T[] | null; error?: string }) => ({ data: r.data ? (r.data[0] ?? undefined) : null, error: r.error });
const members = () => collection(db!, 'passportMembers');
const events = () => collection(db!, 'passportEvents');
const stamps = () => collection(db!, 'passportStamps');

export const useMyMember = (uid?: string) => one(useSnap(() => (uid ? doc(members(), uid) : null), [uid], (_id, d) => d as MemberDoc));
export const useMembers = (enabled: boolean) => {
  const r = useSnap(() => (enabled ? members() : null), [enabled], (_id, d) => d as MemberDoc);
  return { ...r, data: r.data?.sort((a, b) => b.requestedAt - a.requestedAt) ?? null };
};
export const usePassportEvents = () => {
  const r = useSnap(() => events(), [], (id, d) => ({ ...(d as Omit<EventDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.date.localeCompare(a.date)) ?? null };
};
export const useMyStamps = (uid?: string) => useSnap(() => (uid ? query(stamps(), where('uid', '==', uid)) : null), [uid], (id, d) => ({ ...(d as Omit<StampDoc, 'id'>), id }));
export const useEventStamps = (eid?: string) => {
  const r = useSnap(() => (eid ? query(stamps(), where('eventId', '==', eid)) : null), [eid], (id, d) => ({ ...(d as Omit<StampDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => a.at - b.at) ?? null };
};
export const useAllStamps = (enabled: boolean) => useSnap(() => (enabled ? stamps() : null), [enabled], (id, d) => ({ ...(d as Omit<StampDoc, 'id'>), id }));

/** El usuario pide unirse (queda pendiente) o vuelve a pedirlo tras un rechazo o retiro. */
export async function requestMembership(u: { uid: string; name: string }, previous?: MemberDoc) {
  const now = Date.now();
  const base = { uid: u.uid, name: u.name, status: 'pendiente' as const, requestedAt: now, acceptedPrivacy: true, consentVersion: CONSENT_VERSION, updatedAt: now };
  if (previous) await updateDoc(doc(members(), u.uid), base);
  else await setDoc(doc(members(), u.uid), base);
}
export const withdrawMembership = (uid: string) => updateDoc(doc(members(), uid), { status: 'retirado', withdrawnAt: Date.now(), updatedAt: Date.now() });
export const saveMemberProfile = (uid: string, p: { team?: Team | ''; companion?: string }) =>
  updateDoc(doc(members(), uid), { team: p.team || null, companion: p.companion?.trim() || null, updatedAt: Date.now() });

export async function decideMembership(target: MemberDoc, status: 'activo' | 'rechazada' | 'retirado', admin: { uid: string; name: string }) {
  const now = Date.now();
  await updateDoc(doc(members(), target.uid), clean({ status, decidedBy: admin.uid, decidedByName: admin.name, decidedAt: now, updatedAt: now, joinedAt: status === 'activo' && !target.joinedAt ? now : undefined }));
}

export const createEvent = (e: { title: string; date: string; place?: string }, by: string) => {
  const ref = doc(events());
  return setDoc(ref, clean({ title: e.title.trim(), date: e.date, place: e.place?.trim() || undefined, status: 'abierto', createdAt: Date.now(), createdBy: by })).then(() => ref.id);
};
export const setEventStatus = (eid: string, status: 'abierto' | 'cerrado') => updateDoc(doc(events(), eid), { status });
export const deleteEvent = (eid: string) => deleteDoc(doc(events(), eid));

/** El dispositivo del organizador publica un código nuevo; el anterior sigue valiendo hasta que vence. */
export async function publishCode(eid: string) {
  const code = newCode();
  await setDoc(doc(db!, 'passportEvents', eid, 'codes', 'current'), { code, expiresAt: Date.now() + CODE_TTL_MS });
  return code;
}

/** El miembro sella su asistencia con el código vigente (las reglas lo verifican). */
export const stampWithCode = (eid: string, u: { uid: string; name: string }, code: string) =>
  setDoc(doc(stamps(), stampId(eid, u.uid)), { uid: u.uid, eventId: eid, name: u.name, at: Date.now(), via: 'codigo', code });
/** El personal agrega o quita un sello a mano (alguien sin celular, sin señal…). */
export const stampByStaff = (eid: string, m: { uid: string; name: string }) => setDoc(doc(stamps(), stampId(eid, m.uid)), { uid: m.uid, eventId: eid, name: m.name, at: Date.now(), via: 'manual' });
export const removeStamp = (eid: string, uid: string) => deleteDoc(doc(stamps(), stampId(eid, uid)));

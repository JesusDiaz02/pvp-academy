import { collection, deleteDoc, doc, getDocs, query, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { useSnap } from './live';
import { CONSENT_VERSION, DEFAULT_CONFIG, codeId, stampId, type CodeLite, type EventKind, type MemberStatus, type Mission, type PassportConfig, type Team } from './passport';

/**
 * Pasaporte Digital GoBaqSquad. Colecciones en Firestore (todo lo administra el coach):
 *   passportMembers/{uid}        solicitud/estado de cada usuario, minoría de edad y número del pasaporte físico
 *   passportEvents/{eid}         encuentros (los ve cualquier usuario aprobado)
 *   passportStamps/{eid_uid}     asistencia registrada por el admin: foto + Campfire (solo cuenta si están las dos)
 *   passportCodes/{código}       inventario de códigos del programa
 *   passportDeliveries/{id}      entregas (código, pasaporte físico, premio de hito); solo se agregan
 *   passportConfig/main          reglas configurables
 */
export type MemberDoc = {
  uid: string;
  name: string;
  status: MemberStatus;
  requestedAt: number;
  acceptedPrivacy: boolean;
  consentVersion: string;
  updatedAt: number;
  minor?: boolean;
  guardianOk?: boolean;
  team?: Team;
  level?: number;
  companion?: string;
  passportNumber?: string;
  joinedAt?: number;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: number;
  withdrawnAt?: number;
};
export type EventDoc = { id: string; title: string; date: string; kind?: EventKind; postal?: boolean; status: 'abierto' | 'cerrado'; createdAt: number; createdBy: string; place?: string };
export type StampDoc = { id: string; uid: string; eventId: string; name: string; at: number; photo?: boolean; campfire?: boolean; complete?: boolean; via: 'qr' | 'nick' | 'manual' | 'codigo'; by?: string; byName?: string; updatedAt?: number };
export type CodeDoc = CodeLite & { createdAt?: number; deliveredTo?: string; deliveredName?: string; deliveredAt?: number; deliveredBy?: string };
export type DeliveryKind = 'codigo' | 'pasaporte' | 'hito' | 'ticket' | 'postal' | 'premio' | 'tpvp';
export type DeliveryDoc = { id: string; uid: string; name: string; kind: DeliveryKind; label: string; code?: string; milestone?: number; month?: string; eventId?: string; drawId?: string; at: number; by: string; byName: string };
export type MissionDoc = Mission & { id: string; updatedAt?: number };
export type PrizeDoc = { id: string; name: string; donor?: string; qty: number; left: number; kind: 'premio' | 'sticker'; createdAt?: number };
export type DrawDoc = { id: string; at: number; month: string; prizeId: string; prizeName: string; units: number; rule: string; participants: { uid: string; name: string; tickets: number }[]; winners: { uid: string; name: string }[]; by: string; byName: string };
export type AskDoc = { id: string; uid: string; name: string; kind: 'codigo'; at: number };

const clean = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
const one = <T,>(r: { data: T[] | null; error?: string }) => ({ data: r.data ? (r.data[0] ?? undefined) : null, error: r.error });
const members = () => collection(db!, 'passportMembers');
const events = () => collection(db!, 'passportEvents');
const stamps = () => collection(db!, 'passportStamps');
const codes = () => collection(db!, 'passportCodes');
const deliveries = () => collection(db!, 'passportDeliveries');
const asks = () => collection(db!, 'passportAsks');

export const useMyMember = (uid?: string) => one(useSnap(() => (uid ? doc(members(), uid) : null), [uid], (_id, d) => d as MemberDoc));
export const useMembers = (enabled: boolean) => {
  const r = useSnap(() => (enabled ? members() : null), [enabled], (_id, d) => d as MemberDoc);
  return { ...r, data: r.data?.sort((a, b) => b.requestedAt - a.requestedAt) ?? null };
};
export const usePassportEvents = () => {
  const r = useSnap(() => events(), [], (id, d) => ({ ...(d as Omit<EventDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.date.localeCompare(a.date)) ?? null };
};
const mapStamp = (id: string, d: Record<string, unknown>) => ({ ...(d as Omit<StampDoc, 'id'>), id });
export const useMyStamps = (uid?: string) => useSnap(() => (uid ? query(stamps(), where('uid', '==', uid)) : null), [uid], mapStamp);
export const useEventStamps = (eid?: string) => {
  const r = useSnap(() => (eid ? query(stamps(), where('eventId', '==', eid)) : null), [eid], mapStamp);
  return { ...r, data: r.data?.sort((a, b) => a.at - b.at) ?? null };
};
export const useAllStamps = (enabled: boolean) => useSnap(() => (enabled ? stamps() : null), [enabled], mapStamp);
export const useCodes = (enabled: boolean) => useSnap(() => (enabled ? codes() : null), [enabled], (id, d) => ({ ...(d as Omit<CodeDoc, 'id'>), id }));
export const useAllDeliveries = (enabled: boolean) => useSnap(() => (enabled ? deliveries() : null), [enabled], (id, d) => ({ ...(d as Omit<DeliveryDoc, 'id'>), id }));
export const useMyDeliveries = (uid?: string) => {
  const r = useSnap(() => (uid ? query(deliveries(), where('uid', '==', uid)) : null), [uid], (id, d) => ({ ...(d as Omit<DeliveryDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.at - a.at) ?? null };
};
export function usePassportConfig(): PassportConfig {
  const r = one(useSnap(() => (db ? doc(db, 'passportConfig', 'main') : null), [], (_id, d) => d as Partial<PassportConfig>));
  return { ...DEFAULT_CONFIG, ...(r.data ?? {}) };
}
export const saveConfig = (c: PassportConfig) => setDoc(doc(db!, 'passportConfig', 'main'), c);

// ---------------------------------------------------------------- miembros
/** El usuario pide unirse (queda pendiente) o vuelve a pedirlo tras un rechazo o retiro. */
export async function requestMembership(u: { uid: string; name: string }, consent: { minor: boolean }, previous?: MemberDoc) {
  const now = Date.now();
  const base = { uid: u.uid, name: u.name, status: 'pendiente' as const, requestedAt: now, acceptedPrivacy: true, consentVersion: CONSENT_VERSION, minor: consent.minor, guardianOk: consent.minor ? true : false, updatedAt: now };
  if (previous) await updateDoc(doc(members(), u.uid), base);
  else await setDoc(doc(members(), u.uid), base);
}
export const withdrawMembership = (uid: string) => updateDoc(doc(members(), uid), { status: 'retirado', withdrawnAt: Date.now(), updatedAt: Date.now() });
export const saveMemberProfile = (uid: string, p: { team?: Team | ''; companion?: string; level?: number | null }) =>
  updateDoc(doc(members(), uid), { team: p.team || null, companion: p.companion?.trim() || null, level: p.level && p.level >= 1 && p.level <= 80 ? Math.round(p.level) : null, updatedAt: Date.now() });
export async function decideMembership(target: MemberDoc, status: 'activo' | 'rechazada' | 'retirado', admin: { uid: string; name: string }) {
  const now = Date.now();
  await updateDoc(doc(members(), target.uid), clean({ status, decidedBy: admin.uid, decidedByName: admin.name, decidedAt: now, updatedAt: now, joinedAt: status === 'activo' && !target.joinedAt ? now : undefined }));
}
export const setPassportNumber = (uid: string, n: string) => updateDoc(doc(members(), uid), { passportNumber: n.trim() || null, updatedAt: Date.now() });

// ---------------------------------------------------------------- encuentros
export const createEvent = (e: { title: string; date: string; place?: string; kind: EventKind; postal?: boolean }, by: string) => {
  const ref = doc(events());
  return setDoc(ref, clean({ title: e.title.trim(), date: e.date, kind: e.kind, postal: e.postal || undefined, place: e.place?.trim() || undefined, status: 'abierto', createdAt: Date.now(), createdBy: by })).then(() => ref.id);
};
export const setEventStatus = (eid: string, status: 'abierto' | 'cerrado') => updateDoc(doc(events(), eid), { status });

// ---------------------------------------------------------------- asistencia
/**
 * Registra (o corrige) una asistencia. El id es "evento_entrenador", así que nunca se duplica.
 * No espera al servidor: con mala señal queda en el dispositivo y se sincroniza sola (`pending` cuenta lo que falta).
 */
let pendingWrites = 0;
const listeners = new Set<() => void>();
export const pendingCount = () => pendingWrites;
export const onPendingChange = (fn: () => void) => (listeners.add(fn), () => void listeners.delete(fn));
const track = (p: Promise<unknown>) => {
  pendingWrites++;
  listeners.forEach((f) => f());
  const done = () => {
    pendingWrites--;
    listeners.forEach((f) => f());
  };
  p.then(done, done);
  return p;
};
export function recordAttendance(
  eid: string,
  m: { uid: string; name: string },
  v: { photo: boolean; campfire: boolean; via: StampDoc['via'] },
  admin: { uid: string; name: string },
) {
  const now = Date.now();
  // merge: si ya existía (corrección), conserva la hora original de llegada.
  return track(setDoc(doc(stamps(), stampId(eid, m.uid)), { uid: m.uid, eventId: eid, name: m.name, at: now, photo: v.photo, campfire: v.campfire, complete: v.photo && v.campfire, via: v.via, by: admin.uid, byName: admin.name, updatedAt: now }, { merge: true }));
}
export const removeStamp = (eid: string, uid: string) => writeBatch(db!).delete(doc(stamps(), stampId(eid, uid))).commit();

// ---------------------------------------------------------------- códigos y entregas
export async function importCodes(rows: Omit<CodeLite, 'status'>[]) {
  const have = new Set((await getDocs(codes())).docs.map((d) => d.id));
  const fresh = rows.filter((r) => !have.has(r.id));
  const now = Date.now();
  for (let i = 0; i < fresh.length; i += 400) {
    const b = writeBatch(db!);
    for (const r of fresh.slice(i, i + 400)) b.set(doc(codes(), r.id), { ...r, expires: r.expires ?? null, status: 'disponible', createdAt: now });
    await b.commit();
  }
  return { added: fresh.length, skipped: rows.length - fresh.length };
}
/** Entrega un código: lo marca entregado y deja el registro, en un solo paso. Las reglas impiden entregarlo dos veces. */
export async function deliverCode(c: CodeDoc, to: { uid: string; name: string }, admin: { uid: string; name: string }) {
  const now = Date.now();
  const b = writeBatch(db!);
  b.delete(doc(asks(), `${to.uid}_codigo`));
  b.update(doc(codes(), c.id), { status: 'entregado', deliveredTo: to.uid, deliveredName: to.name, deliveredAt: now, deliveredBy: admin.uid });
  b.set(doc(deliveries()), { uid: to.uid, name: to.name, kind: 'codigo', label: `Código del programa (${c.origin || 'sin origen'})`, code: c.code, at: now, by: admin.uid, byName: admin.name });
  await b.commit();
}
export const deliverGeneric = (to: { uid: string; name: string }, d: { kind: DeliveryKind; label: string; month?: string; eventId?: string; drawId?: string; milestone?: number }, admin: { uid: string; name: string }) =>
  setDoc(doc(deliveries()), clean({ uid: to.uid, name: to.name, ...d, at: Date.now(), by: admin.uid, byName: admin.name }));
export const deliverItem = (to: { uid: string; name: string }, kind: 'pasaporte' | 'hito', label: string, admin: { uid: string; name: string }, milestone?: number) =>
  setDoc(doc(deliveries()), clean({ uid: to.uid, name: to.name, kind, label, milestone, at: Date.now(), by: admin.uid, byName: admin.name }));
export { codeId };

// ---------------------------------------------------------------- misión del mes, premios, sorteos y pedidos
export const useMissions = () => useSnap(() => collection(db!, 'passportMissions'), [], (id, d) => ({ ...(d as Omit<MissionDoc, 'id'>), id }));
export const saveMission = (m: Mission) => setDoc(doc(db!, 'passportMissions', m.month), clean({ ...m, updatedAt: Date.now() }));
export const usePrizes = (enabled: boolean) => useSnap(() => (enabled ? collection(db!, 'passportPrizes') : null), [enabled], (id, d) => ({ ...(d as Omit<PrizeDoc, 'id'>), id }));
export const addPrize = (p: { name: string; donor?: string; qty: number; kind: 'premio' | 'sticker' }) => {
  const ref = doc(collection(db!, 'passportPrizes'));
  return setDoc(ref, clean({ name: p.name.trim(), donor: p.donor?.trim() || undefined, qty: p.qty, left: p.qty, kind: p.kind, createdAt: Date.now() }));
};
export const setPrizeLeft = (id: string, left: number) => updateDoc(doc(db!, 'passportPrizes', id), { left: Math.max(0, left) });
export const useDraws = (enabled: boolean) => {
  const r = useSnap(() => (enabled ? collection(db!, 'passportDraws') : null), [enabled], (id, d) => ({ ...(d as Omit<DrawDoc, 'id'>), id }));
  return { ...r, data: r.data?.sort((a, b) => b.at - a.at) ?? null };
};
/** Guarda el sorteo (participantes y ganadores), descuenta los premios y deja a los ganadores por entregar. */
export async function saveDraw(d: Omit<DrawDoc, 'id'>, prizeLeft: number) {
  const ref = doc(collection(db!, 'passportDraws'));
  const b = writeBatch(db!);
  b.set(ref, d);
  b.update(doc(db!, 'passportPrizes', d.prizeId), { left: Math.max(0, prizeLeft - d.units) });
  await b.commit();
  return ref.id;
}
export const useAsks = (enabled: boolean) => useSnap(() => (enabled ? asks() : null), [enabled], (id, d) => ({ ...(d as Omit<AskDoc, 'id'>), id }));
export const useMyAsk = (uid?: string) => one(useSnap(() => (uid ? doc(asks(), `${uid}_codigo`) : null), [uid], (id, d) => ({ ...(d as Omit<AskDoc, 'id'>), id })));
export const askDelivery = (u: { uid: string; name: string }) => setDoc(doc(asks(), `${u.uid}_codigo`), { uid: u.uid, name: u.name, kind: 'codigo', at: Date.now() });
export const cancelAsk = (uid: string) => deleteDoc(doc(asks(), `${uid}_codigo`));

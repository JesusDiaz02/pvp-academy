/**
 * Pasaporte Digital GoBaqSquad — lógica pura (sin Firebase), probada en tests/unit/passport.test.mjs.
 * Un "sello" es la asistencia de un miembro aprobado a un encuentro (evento).
 */
export type MemberStatus = 'pendiente' | 'activo' | 'rechazada' | 'retirado';
export const MEMBER_STATUS_ES: Record<MemberStatus, string> = { pendiente: 'Pendiente', activo: 'Activo', rechazada: 'Rechazada', retirado: 'Retirado' };
export const TEAMS = { valor: 'Valor', mystic: 'Sabiduría', instinct: 'Instinto' } as const;
export type Team = keyof typeof TEAMS;
export const CONSENT_VERSION = 'pasaporte-v1';

export type EventLite = { id: string; title: string; date: string };

/** Mes de una fecha "AAAA-MM-DD" → "AAAA-MM". */
export const monthKey = (date: string) => date.slice(0, 7);
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
export function monthLabel(key: string) {
  const [y, m] = key.split('-');
  return `${MONTHS[Number(m) - 1] ?? key} ${y}`;
}

export type AlbumMonth = { month: string; events: (EventLite & { stamped: boolean })[]; stamped: number; total: number };
/** Álbum: encuentros agrupados por mes (el más reciente primero), marcando cuáles tienen sello. */
export function albumByMonth(events: EventLite[], stamped: Set<string>): AlbumMonth[] {
  const by = new Map<string, AlbumMonth>();
  for (const e of [...events].sort((a, b) => a.date.localeCompare(b.date))) {
    const k = monthKey(e.date);
    const m = by.get(k) ?? { month: k, events: [], stamped: 0, total: 0 };
    const s = stamped.has(e.id);
    m.events.push({ ...e, stamped: s });
    m.total++;
    if (s) m.stamped++;
    by.set(k, m);
  }
  return [...by.values()].sort((a, b) => b.month.localeCompare(a.month));
}

/**
 * Rachas sobre los encuentros ya realizados (fecha <= hoy), en orden cronológico.
 * `current`: encuentros seguidos con sello hasta el último (si el último aún no se sella pero es de hoy, no rompe la racha).
 */
export function streaks(events: EventLite[], stamped: Set<string>, today: string) {
  const done = events.filter((e) => e.date <= today).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  let best = 0;
  let run = 0;
  for (const e of done) {
    run = stamped.has(e.id) ? run + 1 : 0;
    best = Math.max(best, run);
  }
  let current = 0;
  for (let i = done.length - 1; i >= 0; i--) {
    if (stamped.has(done[i].id)) current++;
    else if (i === done.length - 1 && done[i].date === today) continue; // el de hoy todavía puede sellarse
    else break;
  }
  return { current, best, total: done.filter((e) => stamped.has(e.id)).length, held: done.length };
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O/1/I para poder dictarse
/** Código temporal de asistencia de 6 caracteres (aleatorio criptográfico). */
export function newCode(len = 6): string {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => ALPHABET[n % ALPHABET.length]).join('');
}
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const CODE_TTL_MS = 75_000;
export const CODE_ROTATE_MS = 30_000;
export const stampId = (eventId: string, uid: string) => `${eventId}_${uid}`;

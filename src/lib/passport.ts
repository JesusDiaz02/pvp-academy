/**
 * Pasaporte Digital GoBaqSquad — lógica pura (sin Firebase), probada en tests/unit/passport.test.mjs.
 * Un "sello" es la asistencia de un miembro aprobado a un encuentro (evento).
 */
export type MemberStatus = 'pendiente' | 'activo' | 'rechazada' | 'retirado';
export const MEMBER_STATUS_ES: Record<MemberStatus, string> = { pendiente: 'Pendiente', activo: 'Activo', rechazada: 'Rechazada', retirado: 'Retirado' };
export const TEAMS = { valor: 'Valor', mystic: 'Sabiduría', instinct: 'Instinto' } as const;
export type Team = keyof typeof TEAMS;
export const CONSENT_VERSION = 'pasaporte-v1';

export type EventKind = 'sabado' | 'gran' | 'torneo';
export const EVENT_KIND_ES: Record<EventKind, string> = { sabado: 'Sábado normal', gran: 'Gran evento', torneo: 'Torneo / PvP' };
export type EventLite = { id: string; title: string; date: string; kind?: EventKind };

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

export const stampId = (eventId: string, uid: string) => `${eventId}_${uid}`;

/** Una asistencia cuenta solo si el admin marcó la foto y Campfire. Los sellos antiguos (sin la marca) cuentan. */
export const isComplete = (s: { complete?: boolean }) => s.complete !== false;
export const missingOf = (s: { photo?: boolean; campfire?: boolean }) => [...(s.photo === false ? ['la foto de la comunidad'] : []), ...(s.campfire === false ? ['el registro en Campfire'] : [])];

/** QR personal permanente: solo lleva el identificador del entrenador. */
export const QR_PREFIX = 'GBS1:';
export const qrPayload = (uid: string) => QR_PREFIX + uid;
export const parseQr = (text: string) => (text.startsWith(QR_PREFIX) && text.length > QR_PREFIX.length ? text.slice(QR_PREFIX.length).trim() : null);

/** Reglas configurables desde el panel (documento passportConfig/main). */
export type PassportConfig = { codeEveryN: number; reservePct: number; milestones: number[]; passportAt: number };
export const DEFAULT_CONFIG: PassportConfig = { codeEveryN: 5, reservePct: 20, milestones: [10, 20, 30, 40], passportAt: 10 };

/** Hitos que se cruzaron al pasar de `before` a `after` asistencias. */
export const milestonesCrossed = (before: number, after: number, milestones: number[]) => milestones.filter((m) => before < m && after >= m);

// ---------------------------------------------------------------- códigos del programa
export type CodeLite = { id: string; code: string; origin: string; expires: string | null; kind: 'unico' | 'diario'; status: 'disponible' | 'entregado' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const toIso = (s: string) => {
  const t = s.trim();
  if (!t) return null;
  if (DATE_RE.test(t)) return t;
  const m = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/); // dd/mm/aaaa
  return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : undefined;
};
export const codeId = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Pegado masivo: una línea por código → `código, origen, vencimiento, tipo` (separador coma, punto y coma o tabulador). */
export function parseCodes(text: string) {
  const rows: Omit<CodeLite, 'status'>[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  text.split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [c = '', origin = '', exp = '', tipo = ''] = line.split(/[,;\t]/).map((x) => x.trim());
    const id = codeId(c);
    if (/^c[oó]digo$/i.test(c)) return; // encabezado
    if (id.length < 4) return void errors.push(`Línea ${i + 1}: código muy corto.`);
    const expires = toIso(exp);
    if (expires === undefined) return void errors.push(`Línea ${i + 1}: fecha "${exp}" no válida (usa AAAA-MM-DD o DD/MM/AAAA).`);
    if (seen.has(id)) return void errors.push(`Línea ${i + 1}: ${c} está repetido en el pegado.`);
    seen.add(id);
    rows.push({ id, code: c.trim(), origin, expires, kind: /24|dia|diario|diaria/i.test(tipo) ? 'diario' : 'unico' });
  });
  return { rows, errors };
}

/** Días que le quedan a un código (negativo = vencido, null = sin vencimiento). */
export const daysLeft = (expires: string | null, today: string) => (expires ? Math.round((Date.parse(expires) - Date.parse(today)) / 86_400_000) : null);

/**
 * Siguiente código a ofrecer: siempre el que vence antes (sin vencimiento al final, vencidos fuera).
 * Para las entregas normales se respeta la reserva (porcentaje del total, para sorteos); con `useReserve` se puede tocar.
 */
export function pickCode(codes: CodeLite[], cfg: PassportConfig, today: string, useReserve = false) {
  const avail = codes.filter((c) => c.status === 'disponible' && (c.expires === null || c.expires >= today));
  const total = codes.filter((c) => c.status === 'entregado' || avail.includes(c)).length;
  const reserve = Math.ceil((cfg.reservePct / 100) * total);
  if (!useReserve && avail.length <= reserve) return null;
  return [...avail].sort((a, b) => (a.expires ?? '9999-12-31').localeCompare(b.expires ?? '9999-12-31') || a.id.localeCompare(b.id))[0] ?? null;
}
export const reserveCount = (codes: CodeLite[], cfg: PassportConfig, today: string) => {
  const avail = codes.filter((c) => c.status === 'disponible' && (c.expires === null || c.expires >= today)).length;
  const total = codes.filter((c) => c.status === 'entregado').length + avail;
  return Math.min(avail, Math.ceil((cfg.reservePct / 100) * total));
};

// ---------------------------------------------------------------- pendientes de entrega
export type Pending = { uid: string; name: string; attended: number; codesOwed: number; passportOwed: boolean; milestoneOwed: number[] };
/** A quién se le debe algo: códigos (1 cada N quedadas), pasaporte físico (al llegar al hito) y premios de hitos posteriores. */
export function pendingDeliveries(
  members: { uid: string; name: string }[],
  attended: Map<string, number>,
  delivered: { uid: string; kind: string; milestone?: number }[],
  cfg: PassportConfig,
): Pending[] {
  const out: Pending[] = [];
  for (const m of members) {
    const n = attended.get(m.uid) ?? 0;
    const mine = delivered.filter((d) => d.uid === m.uid);
    const codesOwed = Math.max(0, Math.floor(n / cfg.codeEveryN) - mine.filter((d) => d.kind === 'codigo').length);
    const passportOwed = n >= cfg.passportAt && !mine.some((d) => d.kind === 'pasaporte');
    const milestoneOwed = cfg.milestones.filter((x) => x > cfg.passportAt && n >= x && !mine.some((d) => d.kind === 'hito' && d.milestone === x));
    if (codesOwed || passportOwed || milestoneOwed.length) out.push({ uid: m.uid, name: m.name, attended: n, codesOwed, passportOwed, milestoneOwed });
  }
  return out.sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name));
}

/** CSV con comillas para Excel. */
export const toCsv = (rows: (string | number)[][]) => rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');

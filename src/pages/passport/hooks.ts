import { useMemo } from 'react';
import { useAuth } from '../../lib/auth';
import { isComplete, monthCount, streaks, ticketsOfYear, type PassportConfig } from '../../lib/passport';
import { useMissions, useMyAsk, useMyDeliveries, useMyMember, useMyStamps, usePassportConfig, usePassportEvents } from '../../lib/passportData';
import { todayIso } from '../../lib/seasonBundle';

export { isComplete };
/** Todo lo del entrenador conectado: miembro, encuentros, asistencias (completas e incompletas), entregas, misión y reglas. */
export function useMine() {
  const { user } = useAuth();
  const { data: member } = useMyMember(user?.uid);
  const { data: events } = usePassportEvents();
  const active = member?.status === 'activo' ? user?.uid : undefined;
  const { data: stamps } = useMyStamps(active);
  const { data: deliveries } = useMyDeliveries(active);
  const { data: missions } = useMissions();
  const { data: ask } = useMyAsk(active);
  const cfg = usePassportConfig();
  const derived = useMemo(() => {
    const all = stamps ?? [];
    const evs = events ?? [];
    const done = new Set(all.filter(isComplete).map((s) => s.eventId));
    const incomplete = all.filter((s) => !isComplete(s));
    const today = todayIso();
    const month = today.slice(0, 7);
    const mission = (missions ?? []).find((m) => m.month === month);
    return {
      done,
      incomplete,
      count: done.size,
      streak: streaks(evs, done, today),
      month,
      mission,
      monthDone: monthCount(evs, done, month),
      boletos: ticketsOfYear(evs, done, today.slice(0, 4)),
    };
  }, [stamps, events, missions]);
  return { user, member, events: events ?? [], stamps: stamps ?? [], deliveries: deliveries ?? [], cfg, ask: ask ?? undefined, ...derived };
}
export function nextMilestone(cfg: PassportConfig, count: number) {
  const next = cfg.milestones.find((m) => m > count) ?? null;
  const prev = [...cfg.milestones].reverse().find((m) => m <= count) ?? 0;
  return { next, pct: next ? Math.round(((count - prev) / (next - prev)) * 100) : 100 };
}
/** Código del programa: cuántos se han ganado, cuántos recibidos y el avance dentro del ciclo actual. */
export function codeCycle(cfg: PassportConfig, count: number, receivedCodes: number) {
  const earned = Math.floor(count / cfg.codeEveryN);
  return { owed: Math.max(0, earned - receivedCodes), into: count % cfg.codeEveryN, every: cfg.codeEveryN };
}

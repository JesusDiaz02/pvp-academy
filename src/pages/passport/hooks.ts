import { useMemo } from 'react';
import { useAuth } from '../../lib/auth';
import { isComplete, streaks, type PassportConfig } from '../../lib/passport';
import { useMyDeliveries, useMyMember, useMyStamps, usePassportConfig, usePassportEvents } from '../../lib/passportData';
import { todayIso } from '../../lib/seasonBundle';

export { isComplete };
/** Todo lo del entrenador conectado: miembro, encuentros, asistencias (completas e incompletas), entregas y reglas. */
export function useMine() {
  const { user } = useAuth();
  const { data: member } = useMyMember(user?.uid);
  const { data: events } = usePassportEvents();
  const active = member?.status === 'activo' ? user?.uid : undefined;
  const { data: stamps } = useMyStamps(active);
  const { data: deliveries } = useMyDeliveries(active);
  const cfg = usePassportConfig();
  const derived = useMemo(() => {
    const all = stamps ?? [];
    const done = new Set(all.filter(isComplete).map((s) => s.eventId));
    const incomplete = all.filter((s) => !isComplete(s));
    return { done, incomplete, count: done.size, streak: streaks(events ?? [], done, todayIso()) };
  }, [stamps, events]);
  return { user, member, events: events ?? [], stamps: stamps ?? [], deliveries: deliveries ?? [], cfg, ...derived };
}
export function nextMilestone(cfg: PassportConfig, count: number) {
  const next = cfg.milestones.find((m) => m > count) ?? null;
  const prev = [...cfg.milestones].reverse().find((m) => m <= count) ?? 0;
  return { next, pct: next ? Math.round(((count - prev) / (next - prev)) * 100) : 100 };
}

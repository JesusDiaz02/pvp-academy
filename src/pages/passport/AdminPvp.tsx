import { Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { isComplete, shortDay, tournamentTicketsOwed } from '../../lib/passport';
import { deliverGeneric, useAllDeliveries, useAllStamps, useMembers, usePassportEvents } from '../../lib/passportData';
import { fmtDay } from '../../lib/seasonBundle';

/** Pestaña PvP: asistencia a sesiones de torneo y tickets de torneo que se le deben a cada jugador. */
export default function AdminPvp() {
  const { user, isAdmin } = useAuth();
  const { data: members } = useMembers(isAdmin);
  const { data: stamps } = useAllStamps(isAdmin);
  const { data: deliveries } = useAllDeliveries(isAdmin);
  const { data: events } = usePassportEvents();
  if (!isAdmin || !user) return <p className="muted">Solo para administradores.</p>;
  const admin = { uid: user.uid, name: user.name };
  const torneos = (events ?? []).filter((e) => e.kind === 'torneo');
  const active = (members ?? []).filter((m) => m.status === 'activo');
  const owed = tournamentTicketsOwed(events ?? [], active, stamps ?? [], deliveries ?? []);
  return (
    <div className="stack">
      <div className="rowline"><h1 style={{ margin: 0 }}>PvP y torneos</h1><span className="pill gold">Admin</span></div>
      <Link to="/pvp" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>Abrir Liga y Academia PvP →</Link>
      <section className="card stack-sm">
        <strong className="title">Sesiones de torneo</strong>
        {!torneos.length && <span className="muted small">Crea un encuentro de tipo «Torneo / PvP» en Escanear para registrar su asistencia.</span>}
        {torneos.map((e) => {
          const n = (stamps ?? []).filter((s) => s.eventId === e.id && isComplete(s)).length;
          return <div key={e.id} className="rowline" data-testid="torneo-row"><span>{e.title}<br /><span className="muted small">{fmtDay(e.date)}</span></span><strong>{n} asistentes</strong></div>;
        })}
      </section>
      <section className="card stack-sm" data-testid="tpvp">
        <strong className="title">Ticket de torneo · se le debe ({owed.length})</strong>
        {!owed.length && <span className="muted small">No se le debe ticket a nadie.</span>}
        {owed.map((t) => (
          <div key={t.uid + t.eventId} className="rowline" data-testid="tpvp-row">
            <span>{t.name}<br /><span className="muted small">{t.title} · {shortDay(torneos.find((e) => e.id === t.eventId)?.date ?? '2000-01-01')}</span></span>
            <button className="btn small" onClick={() => deliverGeneric(t, { kind: 'tpvp', label: `Ticket de torneo ${t.title}`, eventId: t.eventId }, admin)}>Entregado</button>
          </div>
        ))}
      </section>
      <p className="muted small">El acuerdo de tickets de torneos PvP con Ravenwood se mantiene como está: aquí solo se lleva el registro de a quién se le debe.</p>
    </div>
  );
}

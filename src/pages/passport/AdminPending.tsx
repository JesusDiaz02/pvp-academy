import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { MEMBER_STATUS_ES, isComplete, milestoneLabel, pendingDeliveries, pickCode, postalsOwed, ticketsOwed, toCsv, tournamentTicketsOwed } from '../../lib/passport';
import { decideMembership, deliverCode, deliverGeneric, setPassportNumber, useAllDeliveries, useAllStamps, useAsks, useCodes, useDraws, useMembers, useMissions, usePassportConfig, usePassportEvents, type CodeDoc } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';
import { download } from './download';

type Item = { key: string; uid: string; name: string; group: 'codigos' | 'tickets' | 'pasaportes' | 'premios'; text: string; run: () => Promise<void>; asked?: boolean; needsNumber?: boolean; code?: boolean };

export default function AdminPending() {
  const { user, isAdmin } = useAuth();
  const { data: members } = useMembers(isAdmin);
  const { data: stamps } = useAllStamps(isAdmin);
  const { data: deliveries } = useAllDeliveries(isAdmin);
  const { data: codes } = useCodes(isAdmin);
  const { data: events } = usePassportEvents();
  const { data: missions } = useMissions();
  const { data: draws } = useDraws(isAdmin);
  const { data: asks } = useAsks(isAdmin);
  const cfg = usePassportConfig();
  const [msg, setMsg] = useState('');
  const [chip, setChip] = useState<'todo' | Item['group']>('todo');
  const [offer, setOffer] = useState<{ key: string; code: CodeDoc }>();
  const [num, setNum] = useState<Record<string, string>>({});

  const active = useMemo(() => (members ?? []).filter((m) => m.status === 'activo'), [members]);
  const admin = user ? { uid: user.uid, name: user.name } : { uid: '', name: '' };
  const items = useMemo(() => {
    const st = stamps ?? [];
    const dv = deliveries ?? [];
    const att = new Map<string, number>();
    for (const s of st) if (isComplete(s)) att.set(s.uid, (att.get(s.uid) ?? 0) + 1);
    const out: Item[] = [];
    const askSet = new Set((asks ?? []).map((a) => a.uid));
    for (const p of pendingDeliveries(active, att, dv, cfg)) {
      for (let i = 0; i < p.codesOwed; i++) out.push({ key: `c-${p.uid}-${i}`, uid: p.uid, name: p.name, group: 'codigos', text: `Código del programa · ${p.attended} quedadas`, code: true, asked: askSet.has(p.uid), run: async () => {} });
      if (p.passportOwed) out.push({ key: `p-${p.uid}`, uid: p.uid, name: p.name, group: 'pasaportes', text: `Pasaporte físico · ${cfg.passportAt} quedadas`, needsNumber: true, run: async () => { if (num[p.uid]) await setPassportNumber(p.uid, num[p.uid]); await deliverGeneric(p, { kind: 'pasaporte', label: 'Pasaporte físico con stickers' }, admin); } });
      for (const x of p.milestoneOwed) out.push({ key: `h-${p.uid}-${x}`, uid: p.uid, name: p.name, group: 'pasaportes', text: `${milestoneLabel(x, cfg.passportAt)} · ${x} quedadas`, run: () => deliverGeneric(p, { kind: 'hito', label: `${milestoneLabel(x, cfg.passportAt)} (${x} quedadas)`, milestone: x }, admin) });
    }
    for (const t of ticketsOwed(missions ?? [], active, st, dv)) out.push({ key: `t-${t.uid}-${t.month}`, uid: t.uid, name: t.name, group: 'tickets', text: `Ticket del Mes · misión de ${t.month} completa`, run: () => deliverGeneric(t, { kind: 'ticket', label: `Ticket de ${t.month}`, month: t.month }, admin) });
    for (const t of postalsOwed(events ?? [], active, st, dv)) out.push({ key: `po-${t.uid}-${t.eventId}`, uid: t.uid, name: t.name, group: 'tickets', text: `Postal · ${t.title}`, run: () => deliverGeneric(t, { kind: 'postal', label: `Postal ${t.title}`, eventId: t.eventId }, admin) });
    for (const t of tournamentTicketsOwed(events ?? [], active, st, dv)) out.push({ key: `tp-${t.uid}-${t.eventId}`, uid: t.uid, name: t.name, group: 'tickets', text: `Ticket de torneo PvP · ${t.title}`, run: () => deliverGeneric(t, { kind: 'tpvp', label: `Ticket de torneo ${t.title}`, eventId: t.eventId }, admin) });
    for (const d of draws ?? []) for (const w of d.winners) if (!dv.some((x) => x.kind === 'premio' && x.drawId === d.id && x.uid === w.uid)) out.push({ key: `w-${d.id}-${w.uid}`, uid: w.uid, name: w.name, group: 'premios', text: `Ganó el sorteo: ${d.prizeName}`, run: () => deliverGeneric(w, { kind: 'premio', label: d.prizeName, drawId: d.id }, admin) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, stamps, deliveries, events, missions, draws, asks, cfg, num]);
  if (!isAdmin || !user) return <p className="muted">Solo para administradores.</p>;
  const requests = (members ?? []).filter((m) => m.status === 'pendiente');
  const shown = items.filter((i) => chip === 'todo' || i.group === chip);
  const first = pickCode((codes ?? []) as CodeDoc[], cfg, todayIso());
  const run = async (fn: () => Promise<void>) => {
    setMsg('');
    try { await fn(); } catch { setMsg('No se pudo guardar. Si ya se entregó, actualiza la pantalla.'); }
  };
  const count = (g: Item['group']) => items.filter((i) => i.group === g).length;

  return (
    <div className="stack">
      <div className="rowline"><h1 style={{ margin: 0 }}>Pendientes</h1><span className="pill gold">Admin</span></div>
      {msg && <p className="error small">{msg}</p>}
      <div className="chips" role="tablist">
        {([['todo', `Todo · ${items.length}`], ['codigos', `Códigos · ${count('codigos')}`], ['tickets', `Tickets · ${count('tickets')}`], ['pasaportes', `Pasaportes · ${count('pasaportes')}`], ['premios', `Premios · ${count('premios')}`]] as const).map(([k, l]) => (
          <button key={k} className={chip === k ? 'active' : ''} onClick={() => setChip(k)}>{l}</button>
        ))}
      </div>

      <section className="stack-sm" data-testid="deliveries">
        {!shown.length && <p className="card muted small">No se le debe nada a nadie por ahora.</p>}
        {shown.map((i) => (
          <div key={i.key} className="card stack-sm" data-testid="pending-row">
            <div className="rowline">
              <span><strong>{i.name}</strong>{i.asked && <span className="pill gold" style={{ marginLeft: '.4rem' }}>Lo pidió</span>}<br /><span className="muted small">{i.text}</span></span>
              {offer?.key === i.key ? (
                <span className="rowline">
                  <strong className="mono" data-testid="offered-code">{offer.code.code}</strong>
                  <button className="btn small" onClick={() => run(async () => { await deliverCode(offer.code, { uid: i.uid, name: i.name }, admin); setOffer(undefined); })}>Confirmar entrega</button>
                  <button className="btn ghost small" onClick={() => setOffer(undefined)}>Cancelar</button>
                </span>
              ) : i.code ? (
                first ? <button className="btn small" onClick={() => setOffer({ key: i.key, code: first as CodeDoc })}>Entregar</button> : <span className="small warnbox">Sin códigos fuera de la reserva</span>
              ) : (
                <span className="rowline">
                  {i.needsNumber && <input aria-label={`Número de pasaporte de ${i.name}`} placeholder="N.º" value={num[i.uid] ?? ''} onChange={(e) => setNum({ ...num, [i.uid]: e.target.value })} style={{ width: 80 }} />}
                  <button className="btn small" onClick={() => run(i.run)}>Entregar</button>
                </span>
              )}
            </div>
          </div>
        ))}
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => download('pendientes-de-entrega.csv', toCsv([['Entrenador', 'Qué se le debe'], ...items.map((i) => [i.name, i.text])]))}>Exportar CSV</button>
      </section>

      <section className="card stack-sm">
        <span className="muted small">Código que vence primero</span>
        <strong>{first ? `${first.origin || 'Sin origen'} · ${first.expires ? `vence ${fmtDay(first.expires)}` : 'sin vencimiento'}` : 'No hay códigos disponibles fuera de la reserva'}</strong>
      </section>

      <section className="card stack-sm" data-testid="requests">
        <strong className="title">Solicitudes de ingreso ({requests.length})</strong>
        {!requests.length && <span className="muted small">No hay solicitudes.</span>}
        {requests.map((m) => (
          <div key={m.uid} className="rowline" data-testid="request">
            <span>{m.name} {m.minor && <span className="pill gold">Menor</span>}<br /><span className="muted small">{MEMBER_STATUS_ES[m.status]} · {fmtDay(new Date(m.requestedAt).toISOString().slice(0, 10))}</span></span>
            <span className="rowline">
              <button className="btn small" onClick={() => run(() => decideMembership(m, 'activo', admin))}>Aprobar</button>
              <button className="btn ghost small" onClick={() => run(() => decideMembership(m, 'rechazada', admin))}>Rechazar</button>
            </span>
          </div>
        ))}
      </section>

      <section className="card stack-sm">
        <strong className="title">Entregas recientes</strong>
        {[...(deliveries ?? [])].sort((a, b) => b.at - a.at).slice(0, 8).map((d) => <span key={d.id} className="small">{d.name}: {d.label} <span className="muted">· {d.byName}</span></span>)}
        {!deliveries?.length && <span className="muted small">Todavía no hay entregas.</span>}
      </section>
    </div>
  );
}

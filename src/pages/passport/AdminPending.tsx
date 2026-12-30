import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { MEMBER_STATUS_ES, isComplete, pendingDeliveries, pickCode, toCsv } from '../../lib/passport';
import { decideMembership, deliverCode, deliverItem, setPassportNumber, useAllDeliveries, useAllStamps, useCodes, useMembers, usePassportConfig, type CodeDoc } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';

export function download(name: string, csv: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function AdminPending() {
  const { user, isAdmin } = useAuth();
  const { data: members } = useMembers(isAdmin);
  const { data: stamps } = useAllStamps(isAdmin);
  const { data: deliveries } = useAllDeliveries(isAdmin);
  const { data: codes } = useCodes(isAdmin);
  const cfg = usePassportConfig();
  const [msg, setMsg] = useState('');
  const [offer, setOffer] = useState<{ uid: string; code: CodeDoc }>();
  const [num, setNum] = useState<Record<string, string>>({});

  const active = useMemo(() => (members ?? []).filter((m) => m.status === 'activo'), [members]);
  const pending = useMemo(() => {
    const att = new Map<string, number>();
    for (const s of stamps ?? []) if (isComplete(s)) att.set(s.uid, (att.get(s.uid) ?? 0) + 1);
    return pendingDeliveries(active, att, deliveries ?? [], cfg);
  }, [active, stamps, deliveries, cfg]);
  if (!isAdmin || !user) return <p className="muted">Solo para administradores.</p>;
  const admin = { uid: user.uid, name: user.name };
  const requests = (members ?? []).filter((m) => m.status === 'pendiente');
  const run = async (fn: () => Promise<void>) => {
    setMsg('');
    try { await fn(); } catch { setMsg('No se pudo guardar. Si el código ya se entregó, actualiza la pantalla.'); }
  };
  const nextFor = () => pickCode((codes ?? []) as CodeDoc[], cfg, todayIso()) as CodeDoc | null;

  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Pendientes</h1>
      {msg && <p className="error small">{msg}</p>}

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

      <section className="card stack-sm" data-testid="deliveries">
        <div className="rowline">
          <strong className="title">Pendientes de entrega ({pending.length})</strong>
          <button className="btn ghost small" onClick={() => download('pendientes-de-entrega.csv', toCsv([['Entrenador', 'Quedadas', 'Códigos por entregar', 'Pasaporte físico', 'Hitos'], ...pending.map((p) => [p.name, p.attended, p.codesOwed, p.passportOwed ? 'sí' : 'no', p.milestoneOwed.join(' ')])]))}>Exportar CSV</button>
        </div>
        {!pending.length && <span className="muted small">No se le debe nada a nadie por ahora.</span>}
        {pending.map((p) => {
          const c = nextFor();
          return (
            <div key={p.uid} className="stack-sm" data-testid="pending-row" style={{ borderTop: '1px solid var(--line)', paddingTop: '.6rem' }}>
              <div className="rowline"><strong>{p.name}</strong><span className="muted small">{p.attended} quedadas</span></div>
              {p.passportOwed && (
                <div className="rowline">
                  <span className="small">🏆 Pasaporte físico</span>
                  <span className="rowline">
                    <input aria-label={`Número de pasaporte de ${p.name}`} placeholder="N.º" value={num[p.uid] ?? ''} onChange={(e) => setNum({ ...num, [p.uid]: e.target.value })} style={{ width: 80 }} />
                    <button className="btn small" onClick={() => run(async () => { if (num[p.uid]) await setPassportNumber(p.uid, num[p.uid]); await deliverItem(p, 'pasaporte', 'Pasaporte físico con stickers', admin); })}>Entregado</button>
                  </span>
                </div>
              )}
              {p.milestoneOwed.map((x) => (
                <div key={x} className="rowline"><span className="small">🏅 Premio de {x} quedadas</span><button className="btn small" onClick={() => run(() => deliverItem(p, 'hito', `Premio de ${x} quedadas`, admin, x))}>Entregado</button></div>
              ))}
              {p.codesOwed > 0 && (
                <div className="rowline">
                  <span className="small">🎟️ {p.codesOwed} {p.codesOwed === 1 ? 'código' : 'códigos'}</span>
                  {offer?.uid === p.uid ? (
                    <span className="rowline">
                      <strong className="mono" data-testid="offered-code">{offer.code.code}</strong>
                      <button className="btn small" onClick={() => run(async () => { await deliverCode(offer.code, p, admin); setOffer(undefined); })}>Confirmar entrega</button>
                      <button className="btn ghost small" onClick={() => setOffer(undefined)}>Cancelar</button>
                    </span>
                  ) : c ? (
                    <button className="btn small" onClick={() => setOffer({ uid: p.uid, code: c })}>Entregar código</button>
                  ) : <span className="small warnbox">Sin códigos disponibles fuera de la reserva</span>}
                </div>
              )}
            </div>
          );
        })}
      </section>

      <section className="card stack-sm">
        <strong className="title">Entregas recientes</strong>
        {[...(deliveries ?? [])].sort((a, b) => b.at - a.at).slice(0, 8).map((d) => (
          <span key={d.id} className="small">{d.name}: {d.label} <span className="muted">· {d.byName}</span></span>
        ))}
        {!deliveries?.length && <span className="muted small">Todavía no hay entregas.</span>}
      </section>
    </div>
  );
}

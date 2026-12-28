import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { CODE_ROTATE_MS, MEMBER_STATUS_ES } from '../lib/passport';
import { createEvent, decideMembership, deleteEvent, publishCode, removeStamp, setEventStatus, stampByStaff, useEventStamps, useMembers, usePassportEvents, type EventDoc, type MemberDoc } from '../lib/passportData';
import { fmtDay, todayIso } from '../lib/seasonBundle';
import QrImg from '../components/QrImg';

export default function PasaporteAdmin() {
  const { user, isStaff, isAdmin } = useAuth();
  const [tab, setTab] = useState<'solicitudes' | 'eventos'>('eventos');
  const { data: members } = useMembers(isStaff);
  if (!isStaff || !user) return <p className="muted">Solo el equipo organizador puede ver esta página.</p>;
  const pending = members?.filter((m) => m.status === 'pendiente').length ?? 0;
  return (
    <div className="stack">
      <div className="row-between"><h1 style={{ margin: 0 }}>🛂 Pasaporte · administración</h1><Link to="/pasaporte" className="small">← Mi pasaporte</Link></div>
      <div className="tabs">
        <button className={tab === 'eventos' ? 'active' : ''} onClick={() => setTab('eventos')}>Encuentros</button>
        <button className={tab === 'solicitudes' ? 'active' : ''} onClick={() => setTab('solicitudes')}>Solicitudes{pending ? ` (${pending})` : ''}</button>
      </div>
      {tab === 'solicitudes' ? <Requests members={members} canDecide={isAdmin} admin={{ uid: user.uid, name: user.name }} /> : <Events uid={user.uid} members={members?.filter((m) => m.status === 'activo') ?? []} />}
    </div>
  );
}

function Requests({ members, canDecide, admin }: { members: MemberDoc[] | null; canDecide: boolean; admin: { uid: string; name: string } }) {
  if (!members) return <p className="muted">Cargando…</p>;
  if (!members.length) return <p className="card muted small">Aún no hay solicitudes.</p>;
  return (
    <div className="stack-sm">
      {members.map((m) => (
        <div key={m.uid} className="card stack-sm" data-testid="request">
          <div className="row-between"><strong>{m.name}</strong><span className={`pill enroll-${m.status === 'activo' ? 'inscrito' : m.status}`}>{MEMBER_STATUS_ES[m.status]}</span></div>
          <span className="muted small">Solicitó el {fmtDay(new Date(m.requestedAt).toISOString().slice(0, 10))}</span>
          {canDecide && (
            <div className="row-between">
              {m.status !== 'activo' && <button className="btn small" onClick={() => decideMembership(m, 'activo', admin)}>Aprobar</button>}
              {m.status === 'pendiente' && <button className="btn ghost small" onClick={() => decideMembership(m, 'rechazada', admin)}>Rechazar</button>}
              {m.status === 'activo' && <button className="btn danger small" onClick={() => confirm(`¿Retirar a ${m.name}?`) && decideMembership(m, 'retirado', admin)}>Retirar</button>}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Events({ uid, members }: { uid: string; members: MemberDoc[] }) {
  const { data: events } = usePassportEvents();
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [place, setPlace] = useState('');
  const [sel, setSel] = useState<string>();
  const selected = events?.find((e) => e.id === sel);
  return (
    <div className="stack">
      <section className="card stack-sm">
        <strong>Nuevo encuentro</strong>
        <input aria-label="Nombre del encuentro" placeholder="Nombre (ej. Clase del martes)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <input aria-label="Fecha" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input aria-label="Lugar" placeholder="Lugar (opcional)" value={place} onChange={(e) => setPlace(e.target.value)} />
        <button className="btn small" disabled={!title.trim() || !date} onClick={async () => { const id = await createEvent({ title, date, place }, uid); setTitle(''); setPlace(''); setSel(id); }}>Crear encuentro</button>
      </section>
      {events?.map((e) => (
        <button key={e.id} className={`card row-between${sel === e.id ? ' active' : ''}`} style={{ textAlign: 'left' }} onClick={() => setSel(sel === e.id ? undefined : e.id)}>
          <span><strong>{e.title}</strong><br /><span className="muted small">{fmtDay(e.date)}{e.place ? ` · ${e.place}` : ''}</span></span>
          <span className={`pill ${e.status === 'abierto' ? 'enroll-inscrito' : 'enroll-retirado'}`}>{e.status === 'abierto' ? 'Abierto' : 'Cerrado'}</span>
        </button>
      ))}
      {selected && <EventPanel key={selected.id} ev={selected} members={members} />}
    </div>
  );
}

function EventPanel({ ev, members }: { ev: EventDoc; members: MemberDoc[] }) {
  const { data: stamps } = useEventStamps(ev.id);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => {
    if (ev.status !== 'abierto') return;
    let live = true;
    const tick = () => publishCode(ev.id).then((c) => live && setCode(c), () => live && setErr('No se pudo generar el código.'));
    tick();
    const t = setInterval(tick, CODE_ROTATE_MS);
    return () => { live = false; clearInterval(t); };
  }, [ev.id, ev.status]);
  const done = new Set((stamps ?? []).map((s) => s.uid));
  const link = `${location.origin}/pasaporte/sello/${ev.id}?c=${code}`;
  return (
    <section className="card stack-sm" data-testid="event-panel">
      <strong>{ev.title}</strong>
      {ev.status === 'abierto' ? (
        <div className="stack-sm" style={{ alignItems: 'center' }}>
          {code ? <><QrImg text={link} size={240} label="QR de asistencia" /><div className="code" style={{ fontSize: '2rem', letterSpacing: '.25em' }} data-testid="live-code">{code}</div><span className="muted small">El código cambia cada {CODE_ROTATE_MS / 1000} s. Deja esta pantalla abierta mientras se sella.</span></> : <span className="muted">Generando código…</span>}
          {err && <p className="error small">{err}</p>}
        </div>
      ) : <p className="muted small">Encuentro cerrado: ya no se puede sellar con código.</p>}
      <div className="row-between">
        <button className="btn ghost small" onClick={() => setEventStatus(ev.id, ev.status === 'abierto' ? 'cerrado' : 'abierto')}>{ev.status === 'abierto' ? 'Cerrar encuentro' : 'Reabrir'}</button>
        {!stamps?.length && <button className="btn danger small" onClick={() => confirm('¿Borrar el encuentro?') && deleteEvent(ev.id)}>Borrar</button>}
      </div>
      <strong className="small">Asistencia ({stamps?.length ?? 0})</strong>
      <ul className="small" style={{ margin: 0, paddingLeft: '1.1rem' }}>
        {stamps?.map((s) => <li key={s.id}>{s.name} <span className="muted">({s.via === 'manual' ? 'a mano' : 'código'})</span> <button className="btn ghost small" onClick={() => removeStamp(ev.id, s.uid)}>Quitar</button></li>)}
      </ul>
      {members.filter((m) => !done.has(m.uid)).length > 0 && (
        <details className="small">
          <summary>Sellar a mano</summary>
          <div className="stack-sm" style={{ marginTop: '.4rem' }}>
            {members.filter((m) => !done.has(m.uid)).map((m) => <button key={m.uid} className="btn ghost small" onClick={() => stampByStaff(ev.id, m)}>+ {m.name}</button>)}
          </div>
        </details>
      )}
    </section>
  );
}

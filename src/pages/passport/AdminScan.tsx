import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router-dom';
import QrScanner from '../../components/passport/QrScanner';
import { useAuth } from '../../lib/auth';
import { EVENT_KIND_ES, isComplete, milestonesCrossed, missingOf, parseQr, type EventKind } from '../../lib/passport';
import { createEvent, onPendingChange, pendingCount, recordAttendance, removeStamp, setEventStatus, useAllStamps, useEventStamps, useMembers, usePassportConfig, usePassportEvents, type MemberDoc, type StampDoc } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';

const useOnline = () =>
  useSyncExternalStore(
    (cb) => (addEventListener('online', cb), addEventListener('offline', cb), () => (removeEventListener('online', cb), removeEventListener('offline', cb))),
    () => navigator.onLine,
  );

export default function AdminScan() {
  const { user, isAdmin } = useAuth();
  const { data: members } = useMembers(isAdmin);
  const { data: events } = usePassportEvents();
  const { data: allStamps } = useAllStamps(isAdmin);
  const cfg = usePassportConfig();
  const [sel, setSel] = useState('');
  const [cam, setCam] = useState(false);
  const [q, setQ] = useState('');
  const [pasted, setPasted] = useState('');
  const [target, setTarget] = useState<MemberDoc>();
  const [photo, setPhoto] = useState(false);
  const [campfire, setCampfire] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [showNew, setShowNew] = useState(false);
  const online = useOnline();
  const pending = useSyncExternalStore(onPendingChange, pendingCount);

  // Sin señal, los registros esperan en la memoria de la app: avisa antes de cerrarla con envíos pendientes.
  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [pending]);

  const open = useMemo(() => (events ?? []).filter((e) => e.status === 'abierto'), [events]);
  const eid = sel || open.find((e) => e.date === todayIso())?.id || open[0]?.id || '';
  const ev = events?.find((e) => e.id === eid);
  const { data: stamps } = useEventStamps(eid || undefined);
  const active = useMemo(() => (members ?? []).filter((m) => m.status === 'activo'), [members]);
  const stampOf = (uid: string) => stamps?.find((s) => s.uid === uid);
  const countOf = (uid: string) => (allStamps ?? []).filter((s) => s.uid === uid && isComplete(s)).length;

  if (!isAdmin || !user) return <p className="muted">Solo los administradores pueden registrar asistencia.</p>;
  const admin = { uid: user.uid, name: user.name };

  const pick = (m: MemberDoc) => {
    const ex = stampOf(m.uid);
    setTarget(m);
    setPhoto(ex?.photo ?? false);
    setCampfire(ex?.campfire ?? false);
    setMsg(ex ? { ok: false, text: `${m.name} ya está registrado en este encuentro (${isComplete(ex) ? 'completo' : 'incompleto'}). Puedes corregirlo, no se duplica.` } : undefined);
    setQ('');
  };
  const onScan = (text: string) => {
    const uid = parseQr(text.trim());
    if (!uid) return setMsg({ ok: false, text: 'Ese QR no es de un pasaporte GoBaqSquad.' });
    const m = active.find((x) => x.uid === uid);
    if (!m) return setMsg({ ok: false, text: 'Ese entrenador no está activo en el pasaporte.' });
    pick(m);
  };
  const save = () => {
    if (!target || !eid) return;
    const before = countOf(target.uid);
    const had = stampOf(target.uid);
    const wasComplete = !!had && isComplete(had);
    const willBe = photo && campfire;
    recordAttendance(eid, target, { photo, campfire, via: q ? 'nick' : 'qr' }, admin).catch(() => setMsg({ ok: false, text: 'No se pudo sincronizar; se reintentará solo.' }));
    const after = before + (willBe && !wasComplete ? 1 : !willBe && wasComplete ? -1 : 0);
    const hit = milestonesCrossed(before, after, cfg.milestones);
    setMsg({ ok: true, text: `${willBe ? '✅ Asistencia completa' : '⚠️ Incompleta (no suma)'}: ${target.name}.${hit.length ? ` 🎉 Llegó a ${hit.join(', ')} quedadas${hit.includes(cfg.passportAt) ? ': entregar pasaporte físico' : ''}.` : ''}${online ? '' : ' Guardado sin conexión: se enviará al volver la señal (no cierres la pantalla).'}` });
    setTarget(undefined);
  };

  const hits = q.trim() ? active.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 6) : [];
  const incomplete = (stamps ?? []).filter((s) => !isComplete(s));
  const done = (stamps ?? []).length - incomplete.length;

  return (
    <div className="stack">
      <div className="rowline"><h1 style={{ margin: 0 }}>Escanear</h1><Link to="/pasaporte/perfil" className="small">Mi pasaporte →</Link></div>
      {!online && <p className="offline" role="status">Sin conexión: los registros se guardan mientras no cierres esta pantalla y se envían solos cuando vuelva el internet. No la cierres hasta que no quede nada por sincronizar.</p>}
      {pending > 0 && <p className="offline" role="status" data-testid="pending">{pending} por sincronizar…</p>}

      <section className="card stack-sm">
        <div className="rowline">
          <select aria-label="Encuentro" value={eid} onChange={(e) => setSel(e.target.value)} style={{ flex: 1 }}>
            {!open.length && <option value="">No hay encuentros abiertos</option>}
            {open.map((e) => <option key={e.id} value={e.id}>{e.title} · {fmtDay(e.date)}</option>)}
          </select>
          <button className="btn ghost small" onClick={() => setShowNew(!showNew)}>{showNew ? 'Cerrar' : '+ Nuevo'}</button>
        </div>
        {showNew && <NewEvent uid={user.uid} onCreated={(id) => { setSel(id); setShowNew(false); }} />}
      </section>

      {eid && (
        <section className="card stack-sm">
          <strong className="title">Registrar asistencia</strong>
          <div className="rowline">
            <button className="btn small" onClick={() => setCam(!cam)}>{cam ? 'Apagar cámara' : '📷 Escanear QR'}</button>
          </div>
          {cam && <QrScanner onScan={onScan} />}
          <input aria-label="Buscar por nick" placeholder="Buscar por nick (si el QR falla)" value={q} onChange={(e) => setQ(e.target.value)} />
          {hits.map((m) => <button key={m.uid} className="btn ghost small" onClick={() => pick(m)}>{m.name}{stampOf(m.uid) ? ' · ya registrado' : ''}</button>)}
          <details className="small"><summary>Pegar código del QR</summary>
            <div className="rowline" style={{ marginTop: '.4rem' }}>
              <input aria-label="Código del QR" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="GBS1:…" style={{ flex: 1 }} />
              <button className="btn small" onClick={() => { onScan(pasted); setPasted(''); }}>Usar</button>
            </div>
          </details>
          {msg && <p className={msg.ok ? 'small' : 'warnbox small'} role="status" data-testid="scan-msg">{msg.text}</p>}
          {target && (
            <div className="stack-sm" data-testid="checkin">
              <div className="rowline"><strong className="title" style={{ fontSize: '1.3rem' }}>{target.name}</strong>{target.minor && <span className="pill gold">Menor</span>}<span className="muted small">{countOf(target.uid)} quedadas</span></div>
              <label className={`toggle${photo ? ' on' : ''}`}>Sale en la foto de la comunidad<input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /></label>
              <label className={`toggle${campfire ? ' on' : ''}`}>Registrado en Campfire<input type="checkbox" checked={campfire} onChange={(e) => setCampfire(e.target.checked)} /></label>
              <p className="muted small">Solo suma si están las dos casillas; si falta una queda incompleta y se le avisa.</p>
              <div className="rowline"><button className="btn" onClick={save}>Guardar asistencia</button><button className="btn ghost" onClick={() => setTarget(undefined)}>Cancelar</button></div>
            </div>
          )}
        </section>
      )}

      {ev && (
        <section className="card stack-sm" data-testid="event-panel">
          <div className="rowline"><strong className="title">{ev.title}</strong><span className="pill">{EVENT_KIND_ES[ev.kind ?? 'sabado']}</span></div>
          <span className="small muted">{fmtDay(ev.date)} · <span data-testid="done-count">{done} completas</span> · <span data-testid="incomplete-count">{incomplete.length} incompletas</span></span>
          {incomplete.length > 0 && (
            <div className="stack-sm">
              <strong className="small">Por revisar antes de irse</strong>
              {incomplete.map((s) => <Row key={s.id} s={s} members={active} onFix={pick} />)}
            </div>
          )}
          <strong className="title" style={{ fontSize: '1rem' }}>Últimos registros · {(stamps ?? []).length} hoy</strong>
          <div className="stack-sm" data-testid="feed">
            {[...(stamps ?? [])].sort((a, b) => (b.updatedAt ?? b.at) - (a.updatedAt ?? a.at)).slice(0, 6).map((s) => (
              <div key={s.id} className="rowline card" style={{ padding: '.6rem .9rem', borderRadius: 14 }}>
                <span>{s.name}</span>
                <span className="small" style={{ color: isComplete(s) ? 'var(--accent)' : 'var(--gold)' }}>{isComplete(s) ? `✓ Registrado · ${countOf(s.uid)}.ª quedada` : 'Incompleta'}</span>
              </div>
            ))}
          </div>
          <details className="small"><summary>Asistencia completa ({done})</summary>
            <ul style={{ margin: '.4rem 0 0', paddingLeft: '1.1rem' }}>
              {(stamps ?? []).filter(isComplete).map((s) => <li key={s.id}>{s.name} <button className="btn ghost small" onClick={() => confirm(`¿Quitar la asistencia de ${s.name}?`) && removeStamp(ev.id, s.uid)}>Quitar</button></li>)}
            </ul>
          </details>
          <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setEventStatus(ev.id, 'cerrado')}>Cerrar encuentro</button>
        </section>
      )}
    </div>
  );
}

function Row({ s, members, onFix }: { s: StampDoc; members: MemberDoc[]; onFix: (m: MemberDoc) => void }) {
  const m = members.find((x) => x.uid === s.uid);
  return (
    <div className="rowline" data-testid="incomplete-row">
      <span>{s.name}<br /><span className="muted small">Falta {missingOf(s).join(' y ')}</span></span>
      {m && <button className="btn small" onClick={() => onFix(m)}>Corregir</button>}
    </div>
  );
}

function NewEvent({ uid, onCreated }: { uid: string; onCreated: (id: string) => void }) {
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(todayIso());
  const [place, setPlace] = useState('');
  const [kind, setKind] = useState<EventKind>('sabado');
  const [postal, setPostal] = useState(false);
  useEffect(() => {
    if (!title) setTitle(kind === 'sabado' ? 'Quedada del sábado' : '');
  }, [kind, title]);
  return (
    <div className="stack-sm">
      <select aria-label="Tipo de evento" value={kind} onChange={(e) => setKind(e.target.value as EventKind)}>
        {Object.entries(EVENT_KIND_ES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <input aria-label="Nombre del encuentro" placeholder="Nombre" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input aria-label="Fecha" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
      <input aria-label="Lugar" placeholder="Lugar (opcional)" value={place} onChange={(e) => setPlace(e.target.value)} />
      <label className="check small"><input type="checkbox" checked={postal} onChange={(e) => setPostal(e.target.checked)} /> Se reparte postal a todos los asistentes</label>
      <button className="btn" disabled={!title.trim() || !date} onClick={async () => onCreated(await createEvent({ title, date, place, kind, postal }, uid))}>Crear encuentro</button>
    </div>
  );
}

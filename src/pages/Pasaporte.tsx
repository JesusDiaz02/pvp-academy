import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { albumByMonth, MEMBER_STATUS_ES, monthLabel, normalizeCode, streaks, TEAMS, type Team } from '../lib/passport';
import { requestMembership, saveMemberProfile, stampWithCode, useMyMember, useMyStamps, usePassportEvents, withdrawMembership, type EventDoc, type MemberDoc } from '../lib/passportData';
import { todayIso, fmtDay } from '../lib/seasonBundle';
import CopyCode from '../components/CopyCode';
import QrImg from '../components/QrImg';

const msgOf = (e: unknown) => (e instanceof Error && /permission|insufficient/i.test(e.message) ? 'El código no es válido o ya venció. Pídele al organizador el que se muestra ahora.' : 'No se pudo completar. Inténtalo de nuevo.');

export default function Pasaporte() {
  const { user, isStaff } = useAuth();
  const { eid } = useParams();
  const [sp] = useSearchParams();
  const { data: member, error } = useMyMember(user?.uid);
  const { data: events } = usePassportEvents();
  const { data: stamps } = useMyStamps(member?.status === 'activo' ? user?.uid : undefined);
  if (!user) return null;
  if (member === null && !error) return <p className="muted">Cargando…</p>;
  if (error) return <p className="error">No se pudo cargar tu pasaporte.</p>;
  const stamped = new Set((stamps ?? []).map((s) => s.eventId));
  return (
    <div className="stack">
      <div className="row-between">
        <h1 style={{ margin: 0 }}>🛂 Pasaporte</h1>
        {isStaff && <Link to="/pasaporte/admin" className="small">Administrar →</Link>}
      </div>
      {member?.status !== 'activo' ? (
        <JoinCard uid={user.uid} name={user.name} member={member ?? undefined} />
      ) : (
        <>
          {eid && <StampBox eid={eid} code={sp.get('c') ?? ''} events={events ?? []} stamped={stamped} user={user} />}
          <Credential member={member} user={user} />
          {!eid && <StampBox code="" events={events ?? []} stamped={stamped} user={user} />}
          <Album events={events ?? []} stamped={stamped} />
          <details className="card small">
            <summary>Salir del pasaporte</summary>
            <p className="muted">Dejas de poder sellar. Tus sellos se conservan si decides volver a unirte.</p>
            <button className="btn danger small" onClick={() => confirm('¿Retirarte del pasaporte?') && withdrawMembership(user.uid)}>Retirarme</button>
          </details>
        </>
      )}
    </div>
  );
}

function JoinCard({ uid, name, member }: { uid: string; name: string; member?: MemberDoc }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const status = member?.status;
  if (status === 'pendiente')
    return (
      <section className="card stack-sm">
        <div className="row-between"><strong>Tu solicitud</strong><span className="pill enroll-pendiente">{MEMBER_STATUS_ES.pendiente}</span></div>
        <p className="small">El coach revisará tu solicitud. Cuando la apruebe aparecerá aquí tu credencial y podrás sellar tus asistencias.</p>
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => withdrawMembership(uid)}>Cancelar solicitud</button>
      </section>
    );
  return (
    <section className="card stack-sm enrollcard">
      <strong>Pasaporte Digital GoBaqSquad</strong>
      <p className="small">Tu credencial de entrenador de la comunidad: sellas tu asistencia a cada encuentro, llenas un álbum mensual y llevas tu racha.</p>
      {status === 'rechazada' && <p className="small warnbox">Tu solicitud anterior no fue aprobada. Puedes volver a solicitarla.</p>}
      {status === 'retirado' && <p className="small warnbox">Te retiraste del pasaporte. Puedes volver a solicitarlo.</p>}
      <p className="small muted">Para esto se guardan tu nickname, tu código de entrenador y tus asistencias. Solo los ven tú y el equipo organizador; no son públicos. Si eres menor de edad, un adulto responsable debe estar de acuerdo.</p>
      <label className="check small"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Acepto que se guarden estos datos y, si soy menor, cuento con el permiso de mi acudiente.</label>
      {msg && <p className="error small">{msg}</p>}
      <button className="btn" disabled={!ok || busy} onClick={async () => {
        setBusy(true);
        try { await requestMembership({ uid, name }, member); } catch { setMsg('No se pudo enviar la solicitud.'); } finally { setBusy(false); }
      }}>Solicitar unirme al pasaporte</button>
    </section>
  );
}

function Credential({ member, user }: { member: MemberDoc; user: { uid: string; name: string; trainerCode?: string } }) {
  const [edit, setEdit] = useState(false);
  const [team, setTeam] = useState<Team | ''>(member.team ?? '');
  const [companion, setCompanion] = useState(member.companion ?? '');
  const [big, setBig] = useState(false);
  return (
    <section className={`card stack-sm passport-card${big ? ' big' : ''}`} data-testid="credential">
      <div className="row-between">
        <strong style={{ fontSize: '1.2rem' }}>{user.name}</strong>
        <span className="pill enroll-inscrito">{member.team ? TEAMS[member.team] : 'Entrenador'}</span>
      </div>
      <div><span className="muted small">Código de entrenador </span><CopyCode code={user.trainerCode} /></div>
      {member.companion && <div className="small">Compañero: <strong>{member.companion}</strong></div>}
      <span className="muted small">En el pasaporte desde el {fmtDay(new Date(member.joinedAt ?? member.requestedAt).toISOString().slice(0, 10))}</span>
      {user.trainerCode && big && <div style={{ alignSelf: 'center' }}><QrImg text={user.trainerCode} size={220} label="QR de tu código de entrenador" /></div>}
      <div className="row-between">
        <button className="btn ghost small" onClick={() => setBig(!big)}>{big ? 'Cerrar vista grande' : 'Mostrar QR para agregarme'}</button>
        <button className="btn ghost small" onClick={() => setEdit(!edit)}>{edit ? 'Cancelar' : 'Editar'}</button>
      </div>
      {edit && (
        <div className="stack-sm">
          <label className="field small">Equipo
            <select value={team} onChange={(e) => setTeam(e.target.value as Team | '')}>
              <option value="">—</option>
              {Object.entries(TEAMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="field small">Pokémon compañero
            <input value={companion} maxLength={30} onChange={(e) => setCompanion(e.target.value)} />
          </label>
          <button className="btn small" onClick={async () => { await saveMemberProfile(user.uid, { team, companion }); setEdit(false); }}>Guardar</button>
        </div>
      )}
    </section>
  );
}

function StampBox({ eid, code: initial, events, stamped, user }: { eid?: string; code: string; events: EventDoc[]; stamped: Set<string>; user: { uid: string; name: string } }) {
  const open = events.filter((e) => e.status === 'abierto' && !stamped.has(e.id));
  const [pick, setPick] = useState(eid ?? '');
  const [code, setCode] = useState(initial);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string>();
  const target = eid ?? (pick || open[0]?.id);
  const ev = events.find((e) => e.id === target);
  if (eid && stamped.has(eid)) return <section className="card stamp-pop" role="status">✅ Ya tienes el sello de «{ev?.title}».</section>;
  if (done) return <section className="card stamp-pop" role="status" data-testid="stamped">🎉 ¡Sello conseguido! «{done}»</section>;
  if (!eid && !open.length) return null;
  return (
    <section className="card stack-sm">
      <strong>Sellar asistencia</strong>
      {!eid && open.length > 1 && (
        <select value={target} onChange={(e) => setPick(e.target.value)}>{open.map((e) => <option key={e.id} value={e.id}>{e.title} · {fmtDay(e.date)}</option>)}</select>
      )}
      {ev && <span className="small muted">{ev.title} · {fmtDay(ev.date)}</span>}
      <input aria-label="Código del encuentro" placeholder="Código de 6 caracteres" value={code} maxLength={8} onChange={(e) => setCode(normalizeCode(e.target.value))} style={{ textTransform: 'uppercase', letterSpacing: '.2em' }} />
      {msg && <p className="error small">{msg}</p>}
      <button className="btn" disabled={busy || !target || code.length < 6} onClick={async () => {
        setBusy(true); setMsg('');
        try { await stampWithCode(target!, user, code); setDone(ev?.title ?? 'encuentro'); } catch (e) { setMsg(msgOf(e)); } finally { setBusy(false); }
      }}>Sellar</button>
    </section>
  );
}

function Album({ events, stamped }: { events: EventDoc[]; stamped: Set<string> }) {
  const album = useMemo(() => albumByMonth(events, stamped), [events, stamped]);
  const s = streaks(events, stamped, todayIso());
  return (
    <section className="card stack-sm">
      <div className="row-between"><strong>Mi álbum</strong><span className="small muted">{s.total} de {s.held} encuentros</span></div>
      <div className="row-between small">
        <span>🔥 Racha actual: <strong data-testid="streak">{s.current}</strong></span>
        <span>🏅 Mejor racha: <strong>{s.best}</strong></span>
      </div>
      {!album.length && <p className="muted small">Todavía no hay encuentros creados.</p>}
      {album.map((m) => (
        <div key={m.month} className="stack-sm">
          <span className="small muted">{monthLabel(m.month)} · {m.stamped}/{m.total}</span>
          <div className="stamps">
            {m.events.map((e) => (
              <span key={e.id} className={`stamp${e.stamped ? ' on' : ''}`} title={`${e.title} · ${fmtDay(e.date)}`}>
                <span className="stamp-icon">{e.stamped ? '✅' : '⬜'}</span>
                <span className="small">{fmtDay(e.date)}</span>
              </span>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

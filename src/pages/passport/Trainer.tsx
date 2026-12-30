import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import CopyCode from '../../components/CopyCode';
import QrImg from '../../components/QrImg';
import { useAuth } from '../../lib/auth';
import { albumByMonth, EVENT_KIND_ES, milestoneLabel, missingOf, missionProgress, monthLabel, qrPayload, shortDay, TEAMS, type Team } from '../../lib/passport';
import { askDelivery, cancelAsk, saveMemberProfile, withdrawMembership } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';
import { MemberGate } from './shared';
import { codeCycle, useMine } from './hooks';

function Page({ children }: { children: (m: ReturnType<typeof useMine>) => React.ReactNode }) {
  const m = useMine();
  return <MemberGate member={m.member}>{m.member?.status === 'activo' && children(m)}</MemberGate>;
}
const Bar = ({ pct, gold }: { pct: number; gold?: boolean }) => (
  <div className={`bar${gold ? ' gold' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${Math.min(100, pct)}%` }} /></div>
);
const Row = ({ label, got, of }: { label: string; got: number; of: number }) => (
  <div className="stack-sm" style={{ gap: '.3rem' }}>
    <div className="rowline small"><span>{label}</span><span className="muted">{Math.min(got, of)} de {of}</span></div>
    <Bar pct={Math.round((Math.min(got, of) / of) * 100)} />
  </div>
);
const received = (m: ReturnType<typeof useMine>, kind: string) => m.deliveries.filter((d) => d.kind === kind).length;

// ---------------------------------------------------------------- Inicio
export function Inicio() {
  const { isAdmin } = useAuth();
  const { member } = useMine();
  // Un admin que no es miembro entra directo a su modo admin.
  if (isAdmin && member === undefined) return <Navigate to="/pasaporte/admin" replace />;
  return <Page>{(m) => <InicioBody m={m} isAdmin={isAdmin} />}</Page>;
}
function InicioBody({ m, isAdmin }: { m: ReturnType<typeof useMine>; isAdmin: boolean }) {
  const [showQr, setShowQr] = useState(false);
  const cyc = codeCycle(m.cfg, m.count, received(m, 'codigo'));
  const passportDue = m.count >= m.cfg.passportAt && !m.deliveries.some((d) => d.kind === 'pasaporte');
  const upcoming = [...m.events].filter((e) => e.date >= todayIso() && e.status === 'abierto').sort((a, b) => a.date.localeCompare(b.date))[0];
  const mp = m.mission ? missionProgress(m.mission, m.done) : undefined;
  const missionEvents = m.mission ? m.events.filter((e) => m.mission!.eventIds.includes(e.id)).sort((a, b) => a.date.localeCompare(b.date)) : [];
  return (
    <div className="stack">
      <div>
        <span className="muted small">Pasaporte {todayIso().slice(0, 4)}</span>
        <h1 style={{ margin: 0 }}>Hola, {m.user!.name}</h1>
      </div>
      {isAdmin && <Link to="/pasaporte/admin" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>🛠️ Ir al modo admin</Link>}
      <section className="card stack-sm passport-card" data-testid="credential">
        <div className="rowline">
          <div><span className="nick">{m.user!.name}</span><br /><span className="small">{m.member?.team ? TEAMS[m.member.team] : 'Entrenador'}{m.member?.level ? ` · Nivel ${m.member.level}` : ''}</span></div>
          {m.member?.passportNumber && <span className="pill gold">Pasaporte N.º {m.member.passportNumber}</span>}
        </div>
        <div className="small"><span className="muted">Código de entrenador </span><CopyCode code={m.user!.trainerCode} /></div>
      </section>
      {m.incomplete.map((s) => {
        const ev = m.events.find((e) => e.id === s.eventId);
        return <p key={s.id} className="warnbox small" data-testid="incomplete">⚠️ Tu asistencia a «{ev?.title ?? 'un encuentro'}» quedó incompleta: falta {missingOf(s).join(' y ')}. No suma hasta que el admin la complete.</p>;
      })}
      {passportDue && <p className="warnbox small" data-testid="passport-due">🏆 ¡Llegaste a {m.cfg.passportAt} quedadas! Reclama tu pasaporte físico con un admin.</p>}
      <section className="card stack-sm" data-testid="mission">
        <div className="rowline"><strong className="title">Misión del mes</strong><span className="muted small">{mp ? `${mp.got} de ${mp.total}` : ''}</span></div>
        {m.mission && missionEvents.length ? (
          <>
            <div className="stamps">
              {missionEvents.map((e) => (
                <span key={e.id} className={`stamp${m.done.has(e.id) ? ' on' : ''}`}><span className="stamp-dot">{m.done.has(e.id) ? '★' : ''}</span><span className="small">{shortDay(e.date)}</span></span>
              ))}
            </div>
            <span className="small">Completa los {mp!.total} y recibe el <strong style={{ color: 'var(--gold)' }}>Ticket del Mes</strong>.</span>
          </>
        ) : <span className="muted small">Los admins aún no publican la misión de este mes.</span>}
      </section>
      <section className="card stack-sm">
        <span className="muted small">Próxima quedada{upcoming ? ` · ${shortDay(upcoming.date)}` : ''}</span>
        {upcoming ? <strong className="title" style={{ fontSize: '1.2rem' }}>{upcoming.title}<br /><span className="muted small" style={{ fontWeight: 400 }}>{fmtDay(upcoming.date)}{upcoming.place ? ` · ${upcoming.place}` : ''} · {EVENT_KIND_ES[upcoming.kind ?? 'sabado']}</span></strong> : <span className="muted small">Aún no hay una quedada publicada.</span>}
        <button className="btn" onClick={() => setShowQr(!showQr)}>{showQr ? 'Ocultar mi QR' : 'Mostrar mi QR'}</button>
        {showQr && <div style={{ alignSelf: 'center' }}><QrImg text={qrPayload(m.user!.uid)} size={240} label="Mi QR para la quedada" /></div>}
        <span className="muted small">Muéstraselo al admin después de la foto de la comunidad.</span>
      </section>
      <section className="card stack-sm" data-testid="next-prizes">
        <strong className="title">Próximos premios</strong>
        <Row label="Código del programa" got={cyc.into} of={cyc.every} />
        <Row label="Pasaporte físico" got={m.count} of={m.cfg.passportAt} />
        <span className="small muted" data-testid="count">{m.count} quedadas registradas</span>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Sellos
export function Sellos() {
  return (
    <Page>
      {(m) => {
        const album = albumByMonth(m.events, m.done);
        const partial = new Set(m.incomplete.map((s) => s.eventId));
        const year = todayIso().slice(0, 4);
        const slots = Math.max(10, Math.ceil((m.boletos + 1) / 5) * 5);
        const hitos = [...new Set([m.cfg.codeEveryN, m.cfg.passportAt, ...m.cfg.milestones])].sort((a, b) => a - b);
        return (
          <div className="stack">
            <h1 style={{ margin: 0 }}>Mis quedadas</h1>
            <section className="card rowline">
              <div><span className="muted small">Racha</span><br /><strong className="title" style={{ fontSize: '1.7rem', color: 'var(--gold)' }}><span data-testid="streak">{m.streak.current}</span> seguidas</strong></div>
              <div style={{ textAlign: 'right' }}><span className="muted small">Registradas {year}</span><br /><strong className="title" style={{ fontSize: '1.7rem' }} data-testid="year-count">{m.boletos}</strong></div>
            </section>
            <div className="countgrid">
              {Array.from({ length: slots }, (_, i) => <span key={i} className={i < m.boletos ? 'on' : ''}>{i + 1}</span>)}
            </div>
            <section className="card stack-sm">
              <strong className="title">Hitos</strong>
              {hitos.map((h) => (
                <Row key={h} label={`${h} · ${h === m.cfg.codeEveryN ? 'Código del programa' : milestoneLabel(h, m.cfg.passportAt)}`} got={m.count} of={h} />
              ))}
            </section>
            <strong className="title">Álbum por mes</strong>
            {!album.length && <p className="card muted small">Todavía no hay encuentros creados.</p>}
            {album.map((a) => (
              <section key={a.month} className="card stack-sm">
                <span className="small muted">{monthLabel(a.month)} · {a.stamped}/{a.total}</span>
                <div className="stamps">
                  {a.events.map((e) => (
                    <span key={e.id} className={`stamp${e.stamped ? ' on' : partial.has(e.id) ? ' partial' : ''}${e.kind === 'gran' ? ' big' : ''}`} title={`${e.title} · ${fmtDay(e.date)}`}>
                      <span className="stamp-dot">{e.stamped ? '★' : partial.has(e.id) ? '!' : ''}</span>
                      <span className="small">{shortDay(e.date)}</span>
                    </span>
                  ))}
                </div>
              </section>
            ))}
          </div>
        );
      }}
    </Page>
  );
}

// ---------------------------------------------------------------- Bóveda
export function Boveda() {
  return <Page>{(m) => <BovedaBody m={m} />}</Page>;
}
function BovedaBody({ m }: { m: ReturnType<typeof useMine> }) {
  const cyc = codeCycle(m.cfg, m.count, received(m, 'codigo'));
  const goal = m.mission?.goal ?? 3;
  const qualifies = m.monthDone >= goal;
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Bóveda</h1>
      {cyc.owed > 0 && (
        <section className="card stack-sm" style={{ borderColor: 'var(--gold)' }} data-testid="code-available">
          <span className="pill gold" style={{ alignSelf: 'flex-start' }}>Código disponible</span>
          <strong className="title" style={{ fontSize: '1.3rem' }}>Código del programa{cyc.owed > 1 ? ` (${cyc.owed})` : ''}</strong>
          <span className="muted small">Por tus {m.cfg.codeEveryN} quedadas. Un admin te lo entrega y lo marca.</span>
          {m.ask ? (
            <div className="rowline"><span className="small" data-testid="ask-sent">✅ Pedido enviado: un admin te lo entregará.</span><button className="btn ghost small" onClick={() => cancelAsk(m.user!.uid)}>Cancelar</button></div>
          ) : <button className="btn" onClick={() => askDelivery({ uid: m.user!.uid, name: m.user!.name })}>Pedir entrega</button>}
        </section>
      )}
      <section className="card stack-sm" data-testid="prize-month">
        <span className="muted small">Premio del mes</span>
        {m.mission?.prize ? (
          <>
            <strong className="title" style={{ fontSize: '1.2rem' }}>{m.mission.prize}</strong>
            {qualifies
              ? <span className="small">Calificas con {m.monthDone} quedadas del mes. Participas con <strong>{m.boletos}</strong> {m.boletos === 1 ? 'boleto' : 'boletos'} · un boleto por cada sello.</span>
              : <span className="small muted">Te faltan {goal - m.monthDone} quedadas este mes para participar (meta: {goal}).</span>}
          </>
        ) : <span className="muted small">El premio del mes se publica el día 1.</span>}
      </section>
      <strong className="title">Mi vitrina</strong>
      {!m.deliveries.length && <span className="muted small">Aún no tienes entregas. Se registran cuando un admin te las entrega.</span>}
      <div className="grid2">
        {m.deliveries.map((d) => (
          <div key={d.id} className="card center stack-sm" data-testid="delivery" style={{ padding: '.7rem' }}>
            <span>{d.label}</span>
            {d.code && <CopyCode code={d.code} plain />}
            <span className="muted small">Entregado · {fmtDay(new Date(d.at).toISOString().slice(0, 10))}</span>
          </div>
        ))}
      </div>
      <section className="card stack-sm" style={{ background: 'var(--gold)', color: '#0e1626' }}>
        <strong className="title" style={{ fontSize: '1.2rem' }}>Premios de fin de año</strong>
        <span className="small">Próximamente: la votación abrirá en noviembre.</span>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Aliados
const ALLIES = ['Ravenwood', 'Tecnogamebq', 'Pinverse', 'La Tiendita de Nona', 'Nabo', 'Figtoon', 'Amal 3D'];
export function Aliados() {
  return (
    <Page>
      {() => (
        <div className="stack">
          <h1 style={{ margin: 0 }}>Aliados</h1>
          <p className="muted small">Presenta tu pasaporte físico firmado para canjear. Si hay dudas, el comercio confirma con un admin. El beneficio y el premio del mes de cada aliado se definen con cada uno.</p>
          {ALLIES.map((a) => (
            <section key={a} className="card rowline">
              <div><strong className="title">{a}</strong><br /><span className="muted small">Beneficio especial · Premio del mes</span></div>
              <span className="pill" style={{ background: 'var(--accent)', color: '#0e1626' }}>Por acordar</span>
            </section>
          ))}
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------- Perfil
export function Perfil() {
  const { logout } = useAuth();
  return <Page>{(m) => <PerfilBody m={m} onLogout={logout} />}</Page>;
}
function PerfilBody({ m, onLogout }: { m: ReturnType<typeof useMine>; onLogout: () => void }) {
  const [edit, setEdit] = useState(false);
  const [team, setTeam] = useState<Team | ''>(m.member?.team ?? '');
  const [level, setLevel] = useState(m.member?.level ? String(m.member.level) : '');
  const [companion, setCompanion] = useState(m.member?.companion ?? '');
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Mi perfil</h1>
      <section className="card stack-sm" style={{ alignItems: 'center' }}>
        <span className="muted small center">Muestra este QR al admin en cada quedada</span>
        <QrImg text={qrPayload(m.user!.uid)} size={230} label="Mi QR personal" />
      </section>
      <section className="card stack-sm">
        <div className="rowline"><span className="muted small">Nick</span><strong>{m.user!.name}</strong></div>
        <div className="rowline"><span className="muted small">Código de entrenador</span><CopyCode code={m.user!.trainerCode} /></div>
        <div className="rowline"><span className="muted small">Equipo</span><span>{m.member?.team ? TEAMS[m.member.team] : '—'}{m.member?.level ? ` · Nivel ${m.member.level}` : ''}</span></div>
        <div className="rowline"><span className="muted small">Pasaporte físico</span><span>{m.member?.passportNumber ? `N.º ${m.member.passportNumber}` : 'se asigna al entregarlo'}</span></div>
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(!edit)}>{edit ? 'Cancelar' : 'Editar equipo, nivel y compañero'}</button>
        {edit && (
          <div className="stack-sm">
            <label className="field small">Equipo
              <select value={team} onChange={(e) => setTeam(e.target.value as Team | '')}>
                <option value="">—</option>
                {Object.entries(TEAMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field small">Nivel<input inputMode="numeric" value={level} maxLength={2} onChange={(e) => setLevel(e.target.value.replace(/\D/g, ''))} /></label>
            <label className="field small">Pokémon compañero<input value={companion} maxLength={30} onChange={(e) => setCompanion(e.target.value)} /></label>
            <button className="btn small" onClick={async () => { await saveMemberProfile(m.user!.uid, { team, companion, level: Number(level) || null }); setEdit(false); }}>Guardar</button>
          </div>
        )}
      </section>
      <details className="card small">
        <summary>Salir del pasaporte</summary>
        <p className="muted">Dejas de aparecer para los admins. Tus asistencias se conservan si decides volver.</p>
        <button className="btn danger small" onClick={() => confirm('¿Retirarte del pasaporte?') && withdrawMembership(m.user!.uid)}>Retirarme</button>
      </details>
      <button className="btn ghost small" onClick={onLogout}>Cerrar sesión</button>
    </div>
  );
}

import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import CopyCode from '../../components/CopyCode';
import QrImg from '../../components/QrImg';
import { useAuth } from '../../lib/auth';
import { albumByMonth, EVENT_KIND_ES, missingOf, monthLabel, qrPayload, TEAMS, type Team } from '../../lib/passport';
import { saveMemberProfile, withdrawMembership } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';
import { MemberGate } from './shared';
import { useMine, nextMilestone } from './hooks';

function Page({ children }: { children: (m: ReturnType<typeof useMine>) => React.ReactNode }) {
  const m = useMine();
  return <MemberGate member={m.member}>{m.member?.status === 'activo' && children(m)}</MemberGate>;
}

const Bar = ({ pct, gold }: { pct: number; gold?: boolean }) => (
  <div className={`bar${gold ? ' gold' : ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
);

// ---------------------------------------------------------------- Inicio
export function Inicio() {
  const { isAdmin } = useAuth();
  const { member } = useMine();
  // Un admin que no es miembro entra directo a su modo admin.
  if (isAdmin && member === undefined) return <Navigate to="/pasaporte/admin" replace />;
  return (
    <Page>
      {(m) => {
        const { next, pct } = nextMilestone(m.cfg, m.count);
        const upcoming = [...m.events].filter((e) => e.date >= todayIso() && e.status === 'abierto').sort((a, b) => a.date.localeCompare(b.date))[0];
        const passportDue = m.count >= m.cfg.passportAt && !m.deliveries.some((d) => d.kind === 'pasaporte');
        return (
          <div className="stack">
            {isAdmin && <Link to="/pasaporte/admin" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>🛠️ Ir al modo admin</Link>}
            <section className="card stack-sm passport-card" data-testid="credential">
              <div className="rowline"><span className="nick">{m.user!.name}</span><span className="pill">{m.member?.team ? TEAMS[m.member.team] : 'Entrenador'}</span></div>
              <div><span className="muted small">Código de entrenador </span><CopyCode code={m.user!.trainerCode} /></div>
              {m.member?.companion && <div className="small">Compañero: <strong>{m.member.companion}</strong></div>}
              {m.member?.passportNumber && <div className="small">Pasaporte físico N.º <strong>{m.member.passportNumber}</strong></div>}
            </section>
            {m.incomplete.map((s) => {
              const ev = m.events.find((e) => e.id === s.eventId);
              return <p key={s.id} className="warnbox small" data-testid="incomplete">⚠️ Tu asistencia a «{ev?.title ?? 'un encuentro'}» quedó incompleta: falta {missingOf(s).join(' y ')}. No suma hasta que el admin la complete.</p>;
            })}
            {passportDue && <p className="warnbox small" data-testid="passport-due">🏆 ¡Llegaste a {m.cfg.passportAt} quedadas! Reclama tu pasaporte físico con un admin.</p>}
            <section className="card stack-sm">
              <div className="rowline"><strong className="title">Mi progreso</strong><span className="muted small" data-testid="count">{m.count} quedadas</span></div>
              <Bar pct={pct} />
              <span className="small muted">{next ? `Próximo hito: ${next} quedadas (te faltan ${next - m.count})` : '¡Completaste todos los hitos!'}</span>
              <div className="rowline small"><span>🔥 Racha: <strong data-testid="streak">{m.streak.current}</strong></span><span>Mejor: <strong>{m.streak.best}</strong></span></div>
            </section>
            <section className="card stack-sm">
              <strong className="title">Próxima quedada</strong>
              {upcoming ? <span>{upcoming.title}<br /><span className="muted small">{fmtDay(upcoming.date)}{upcoming.place ? ` · ${upcoming.place}` : ''} · {EVENT_KIND_ES[upcoming.kind ?? 'sabado']}</span></span> : <span className="muted small">Aún no hay una quedada publicada.</span>}
              <span className="muted small">Al llegar, muestra tu QR personal (pestaña Perfil) al admin después de la foto de la comunidad.</span>
            </section>
          </div>
        );
      }}
    </Page>
  );
}

// ---------------------------------------------------------------- Sellos
export function Sellos() {
  return (
    <Page>
      {(m) => {
        const album = albumByMonth(m.events, m.done);
        const partial = new Set(m.incomplete.map((s) => s.eventId));
        const year = String(new Date().getFullYear());
        const inYear = m.events.filter((e) => e.date.startsWith(year) && m.done.has(e.id)).length;
        const month = album.find((a) => a.month === todayIso().slice(0, 7));
        return (
          <div className="stack">
            <h1 style={{ margin: 0 }}>Sellos</h1>
            <section className="card stack-sm">
              <div className="rowline small">
                <span>🔥 Racha actual <strong data-testid="streak">{m.streak.current}</strong></span>
                <span>Mejor racha <strong>{m.streak.best}</strong></span>
                <span>Total {year}: <strong>{inYear}</strong></span>
              </div>
              {month && <><span className="small muted">Meta de {monthLabel(month.month)}: {month.stamped} de {month.total}</span><Bar pct={month.total ? Math.round((month.stamped / month.total) * 100) : 0} /></>}
            </section>
            {!album.length && <p className="card muted small">Todavía no hay encuentros creados.</p>}
            {album.map((a) => (
              <section key={a.month} className="card stack-sm">
                <span className="small muted">{monthLabel(a.month)} · {a.stamped}/{a.total}</span>
                <div className="stamps">
                  {a.events.map((e) => (
                    <span key={e.id} className={`stamp${e.stamped ? ' on' : partial.has(e.id) ? ' partial' : ''}${e.kind === 'gran' ? ' big' : ''}`} title={`${e.title} · ${fmtDay(e.date)}`}>
                      <span className="stamp-dot">{e.stamped ? '★' : partial.has(e.id) ? '!' : ''}</span>
                      <span className="small">{fmtDay(e.date)}</span>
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
  return (
    <Page>
      {(m) => (
        <div className="stack">
          <h1 style={{ margin: 0 }}>Bóveda</h1>
          <section className="card stack-sm">
            <strong className="title">Lo que has recibido</strong>
            {!m.deliveries.length && <span className="muted small">Aún no tienes entregas. Se registran cuando un admin te las entrega.</span>}
            {m.deliveries.map((d) => (
              <div key={d.id} className="rowline" data-testid="delivery">
                <span>{d.label}<br /><span className="muted small">{fmtDay(new Date(d.at).toISOString().slice(0, 10))}</span></span>
                {d.code && <CopyCode code={d.code} plain />}
              </div>
            ))}
          </section>
          <section className="card stack-sm"><strong className="title">Premios disponibles</strong><span className="muted small">Pronto: aquí verás los premios que ganes, con su QR de un solo uso.</span></section>
          <section className="card stack-sm"><span className="pill gold" style={{ alignSelf: 'flex-start' }}>Fin de año</span><strong className="title">Premios de Fin de Año</strong><span className="muted small">Próximamente.</span></section>
        </div>
      )}
    </Page>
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
          <p className="muted small">El beneficio se canjea presentando tu pasaporte físico completo y firmado.</p>
          {ALLIES.map((a) => (
            <section key={a} className="card stack-sm">
              <strong className="title">{a}</strong>
              <span className="small">Beneficio: <span className="muted">Por acordar</span></span>
              <span className="small">Premio del mes: <span className="muted">Por acordar</span></span>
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
  return (
    <Page>
      {(m) => <PerfilBody m={m} onLogout={logout} />}
    </Page>
  );
}
function PerfilBody({ m, onLogout }: { m: ReturnType<typeof useMine>; onLogout: () => void }) {
  const [edit, setEdit] = useState(false);
  const [team, setTeam] = useState<Team | ''>(m.member?.team ?? '');
  const [companion, setCompanion] = useState(m.member?.companion ?? '');
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Perfil</h1>
      <section className="card stack-sm" style={{ alignItems: 'center' }}>
        <strong className="title">Mi QR personal</strong>
        <QrImg text={qrPayload(m.user!.uid)} size={230} label="Mi QR personal" />
        <span className="muted small center">Muéstraselo al admin en cada quedada. Es permanente.</span>
      </section>
      <section className="card stack-sm">
        <div className="rowline"><strong>{m.user!.name}</strong><CopyCode code={m.user!.trainerCode} /></div>
        <span className="small muted">Pasaporte físico: {m.member?.passportNumber ? `N.º ${m.member.passportNumber}` : 'se asigna cuando te lo entreguen'}</span>
        <span className="small muted">En el pasaporte desde el {fmtDay(new Date(m.member?.joinedAt ?? m.member?.requestedAt ?? Date.now()).toISOString().slice(0, 10))}</span>
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(!edit)}>{edit ? 'Cancelar' : 'Editar equipo y compañero'}</button>
        {edit && (
          <div className="stack-sm">
            <label className="field small">Equipo
              <select value={team} onChange={(e) => setTeam(e.target.value as Team | '')}>
                <option value="">—</option>
                {Object.entries(TEAMS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label className="field small">Pokémon compañero<input value={companion} maxLength={30} onChange={(e) => setCompanion(e.target.value)} /></label>
            <button className="btn small" onClick={async () => { await saveMemberProfile(m.user!.uid, { team, companion }); setEdit(false); }}>Guardar</button>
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

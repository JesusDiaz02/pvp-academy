import { useState, type ReactNode } from 'react';
import { useAuth } from '../../lib/auth';
import { MEMBER_STATUS_ES } from '../../lib/passport';
import { requestMembership, withdrawMembership, type MemberDoc } from '../../lib/passportData';

/** Muestra el contenido solo a miembros aprobados; si no, la solicitud de ingreso. */
export function MemberGate({ member, children }: { member: MemberDoc | null | undefined; children: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (member === null) return <p className="muted">Cargando…</p>;
  if (member?.status === 'activo') return <>{children}</>;
  return <JoinCard uid={user.uid} name={user.name} member={member} />;
}

function JoinCard({ uid, name, member }: { uid: string; name: string; member?: MemberDoc }) {
  const [ok, setOk] = useState(false);
  const [minor, setMinor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const status = member?.status;
  if (status === 'pendiente')
    return (
      <section className="card stack-sm">
        <div className="row-between"><strong>Tu solicitud</strong><span className="pill">{MEMBER_STATUS_ES.pendiente}</span></div>
        <p className="small">El coach revisará tu solicitud. Cuando la apruebe aparecerá aquí tu pasaporte.</p>
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => withdrawMembership(uid)}>Cancelar solicitud</button>
      </section>
    );
  return (
    <section className="card stack-sm">
      <h2 style={{ margin: 0 }}>Pasaporte GoBaqSquad</h2>
      <p className="small">Tu credencial de entrenador de la comunidad: el admin registra tu asistencia a cada quedada, llenas tu álbum y ganas premios.</p>
      {status === 'rechazada' && <p className="small warnbox">Tu solicitud anterior no fue aprobada. Puedes volver a solicitarla.</p>}
      {status === 'retirado' && <p className="small warnbox">Te retiraste del pasaporte. Puedes volver a solicitarlo.</p>}
      <p className="small muted">
        Tratamiento de datos (Ley 1581 de 2012): se guardan tu nickname, tu código de entrenador y tus asistencias, solo para operar el pasaporte y entregar premios. Los ven tú y los administradores; no aparecen en tablas públicas. Puedes retirarte cuando quieras.
      </p>
      <label className="check small"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} /> Autorizo el tratamiento de mis datos para el pasaporte.</label>
      <label className="check small"><input type="checkbox" checked={minor} onChange={(e) => setMinor(e.target.checked)} /> Soy menor de edad y un adulto responsable me autoriza.</label>
      {msg && <p className="error small">{msg}</p>}
      <button className="btn" disabled={!ok || busy} onClick={async () => {
        setBusy(true);
        try { await requestMembership({ uid, name }, { minor }, member); } catch { setMsg('No se pudo enviar la solicitud.'); } finally { setBusy(false); }
      }}>Solicitar unirme al pasaporte</button>
    </section>
  );
}

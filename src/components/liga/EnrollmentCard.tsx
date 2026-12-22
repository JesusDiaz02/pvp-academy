import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { CAPS, ENROLLMENT_STATUS_ES, MAX_TOTAL } from '../../lib/season';
import { requestEnrollment, SEASON_ID, useMyEnrollment, withdrawEnrollment } from '../../lib/seasonData';
import { fmtDay } from '../../lib/seasonBundle';

const dayOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const KEY = `pvp-academy.liga.no-por-ahora.${SEASON_ID}`;

/**
 * Inscripción a GoBaqSquad Academy — Segunda Temporada. Usa la cuenta y el perfil que ya existen:
 * no pide nombre ni datos de nuevo, solo la decisión y la aceptación de las reglas.
 */
export default function EnrollmentCard() {
  const { user } = useAuth();
  const { data: enrollment } = useMyEnrollment(user?.uid);
  const [step, setStep] = useState<'ask' | 'confirm'>('ask');
  const [accepted, setAccepted] = useState(false);
  const [declined, setDeclined] = useState(() => localStorage.getItem(KEY) === '1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  if (!user || enrollment === null) return null;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      setStep('ask');
      setAccepted(false);
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const status = enrollment?.status;
  const canAsk = !enrollment || status === 'retirado' || status === 'rechazada';

  if (status === 'inscrito') {
    return (
      <section className="card stack-sm">
        <div className="row-between">
          <strong>Tu inscripción a la liga</strong>
          <span className="pill enroll-inscrito">{ENROLLMENT_STATUS_ES.inscrito}</span>
        </div>
        <span className="muted small">Inscrito desde el {fmtDay(enrollment!.enrolledDate ?? enrollment!.requestedDate)}.</span>
        {msg && <p className="error small">{msg}</p>}
        <details>
          <summary className="small">Retirarme de la liga</summary>
          <div className="stack-sm" style={{ marginTop: '.4rem' }}>
            <p className="muted small">Dejas de aparecer en la clasificación; tu historial se conserva y puedes volver a inscribirte.</p>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (opcional)" aria-label="Motivo del retiro" />
            <button
              className="btn danger small"
              style={{ alignSelf: 'flex-start' }}
              disabled={busy}
              onClick={() => confirm('¿Retirarte de la liga?') && run(() => withdrawEnrollment({ uid: user.uid, name: user.name }, 'inscrito', reason.trim()))}
            >
              Retirarme
            </button>
          </div>
        </details>
      </section>
    );
  }

  if (status === 'pendiente') {
    return (
      <section className="card stack-sm">
        <div className="row-between">
          <strong>Tu inscripción a la liga</strong>
          <span className="pill enroll-pendiente">{ENROLLMENT_STATUS_ES.pendiente}</span>
        </div>
        <p className="small">Enviaste tu solicitud el {fmtDay(enrollment!.requestedDate ?? dayOf(enrollment!.requestedAt))}. El administrador la revisará; mientras tanto no sumas puntos ni apareces en la clasificación.</p>
        {msg && <p className="error small">{msg}</p>}
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => confirm('¿Cancelar tu solicitud?') && run(() => withdrawEnrollment({ uid: user.uid, name: user.name }, 'pendiente', 'El jugador canceló su solicitud.'))}>
          Cancelar mi solicitud
        </button>
      </section>
    );
  }

  // No inscrito, retirado o rechazado: puede pedirlo
  if (canAsk && declined && !enrollment) {
    return (
      <p className="card small muted">
        Por ahora solo usas la aplicación.{' '}
        <button
          className="btn ghost small"
          onClick={() => {
            localStorage.removeItem(KEY);
            setDeclined(false);
          }}
        >
          Quiero participar en la liga
        </button>
      </p>
    );
  }

  return (
    <section className="card stack-sm enrollcard">
      <h3>GoBaqSquad Academy — Segunda Temporada</h3>
      {status === 'rechazada' && <p className="small warnbox">Tu solicitud anterior no fue aprobada. Puedes volver a solicitarla.</p>}
      {status === 'retirado' && <p className="small warnbox">Te retiraste de la liga. Si vuelves a inscribirte, se recupera lo que quedó registrado.</p>}
      {step === 'ask' ? (
        <>
          <p>¿Deseas participar oficialmente en la Segunda Temporada de GoBaqSquad Academy?</p>
          <button className="btn" onClick={() => setStep('confirm')}>
            Sí, quiero participar en la liga
          </button>
          {!enrollment && (
            <button
              className="btn ghost"
              onClick={() => {
                localStorage.setItem(KEY, '1');
                setDeclined(true);
              }}
            >
              No, por ahora solo quiero utilizar la aplicación
            </button>
          )}
          <p className="muted small">Usas la cuenta que ya tienes: no se piden tus datos otra vez. La inscripción no suma puntos por sí sola; se ganan con asistencia, talleres, torneos y Checkpoints.</p>
        </>
      ) : (
        <>
          <p className="small">Antes de confirmar, estas son las reglas de puntuación (máximo {MAX_TOTAL} puntos):</p>
          <ul className="changes small">
            <li>
              <strong>Constancia ({CAPS.constancia}):</strong> 3 puntos por sesión asistida, y 4 más si asistes a las 12.
            </li>
            <li>
              <strong>Formación ({CAPS.formacion}):</strong> talleres evaluados de 0 a 5 en cada sesión.
            </li>
            <li>
              <strong>Competencia ({CAPS.competencia}):</strong> tus 10 mejores de 12 torneos semanales.
            </li>
            <li>
              <strong>Checkpoints ({CAPS.checkpoints}):</strong> 3 League Challenge y la League Cup.
            </li>
          </ul>
          <p className="small">
            <a href="/liga/reglas" target="_blank" rel="noreferrer">
              Ver las reglas completas
            </a>
            . Si entras después de que empezó la temporada, solo cuentan las actividades desde tu inscripción.
          </p>
          <label className="check small">
            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            He leído y acepto las reglas de puntuación de la temporada.
          </label>
          {msg && <p className="error small">{msg}</p>}
          <div className="row-between">
            <button className="btn" disabled={!accepted || busy} onClick={() => run(() => requestEnrollment({ uid: user.uid, name: user.name }, status))}>
              Confirmar mi participación
            </button>
            <button className="btn ghost small" onClick={() => setStep('ask')}>
              Volver
            </button>
          </div>
        </>
      )}
    </section>
  );
}

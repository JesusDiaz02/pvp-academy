import { useEffect, useRef } from 'react';
import { useAuth } from '../lib/auth';
import { requestAccess } from '../lib/access';

/** Pantalla para cuentas que todavía no están aprobadas por el coach (pre-registro). */
export default function AccessGate() {
  const { user, access } = useAuth();
  const sent = useRef(false);
  useEffect(() => {
    // Primera vez: se deja la solicitud automáticamente al terminar el perfil.
    if (user && !access && !sent.current) {
      sent.current = true;
      requestAccess({ uid: user.uid, name: user.name, email: user.email }).catch(() => (sent.current = false));
    }
  }, [user, access]);
  const rejected = access?.status === 'rechazado';
  return (
    <section className="card stack-sm center" data-testid="access-gate">
      <h2>{rejected ? 'Tu solicitud no fue aprobada' : 'Solicitud enviada'}</h2>
      {rejected ? (
        <>
          <p className="small">Esta app es para el grupo GoBaqSquad. Si crees que es un error, habla con el coach y vuelve a solicitar acceso.</p>
          <button className="btn" onClick={() => user && requestAccess({ uid: user.uid, name: user.name }, access)}>Volver a solicitar acceso</button>
        </>
      ) : (
        <p className="small">Hola {user?.name}. Para mantener la app solo para el grupo, el coach debe aprobar tu cuenta. Cuando lo haga, esta pantalla se actualiza sola.</p>
      )}
    </section>
  );
}

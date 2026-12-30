import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';

/** Pantalla de entrada: separa la parte de PvP de la del Pasaporte. */
export default function Hub() {
  const { user, isAdmin } = useAuth();
  return (
    <div className="stack">
      <section className="card hero">
        <h1>¡Hola{user ? `, ${user.name}` : ''}! 👋</h1>
        <p>¿A dónde quieres ir?</p>
      </section>
      <div className="grid2">
        <Link to="/pvp" className="card tile" data-testid="go-pvp">
          <span className="tile-icon">⚔️</span>
          <strong>PvP</strong>
          <span className="muted small">Rankings, Pokédex, IVs, equipos, torneos, exámenes y la Liga</span>
        </Link>
        <Link to={isAdmin ? '/pasaporte/admin' : '/pasaporte'} className="card tile" data-testid="go-pasaporte">
          <span className="tile-icon">🛂</span>
          <strong>Pasaporte</strong>
          <span className="muted small">Tu credencial, sellos de asistencia a los encuentros, álbum y rachas</span>
        </Link>
      </div>
    </div>
  );
}

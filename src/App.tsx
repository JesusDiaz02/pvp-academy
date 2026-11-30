import { NavLink, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { firebaseEnabled } from './lib/firebase';
import Home from './pages/Home';
import Rankings from './pages/Rankings';
import Pokedex from './pages/Pokedex';
import PokemonDetail from './pages/PokemonDetail';
import IVCalc from './pages/IVCalc';
import Teams from './pages/Teams';
import TeamEditor from './pages/TeamEditor';
import Login from './pages/Login';
import CoachPanel from './pages/CoachPanel';
import Novedades from './pages/Novedades';

const NAV = [
  { to: '/', label: 'Inicio', icon: '🏠' },
  { to: '/rankings', label: 'Rankings', icon: '🏆' },
  { to: '/pokedex', label: 'Pokédex', icon: '📖' },
  { to: '/ivs', label: 'IVs', icon: '🧮' },
  { to: '/equipos', label: 'Equipos', icon: '🛡️' },
];

export default function App() {
  const { user, logout, isAdmin } = useAuth();
  return (
    <div className="app">
      <header className="topbar">
        <NavLink to="/" className="brand">
          ⚔️ PvP Academy
        </NavLink>
        <div className="topbar-user">
          {!firebaseEnabled && <span className="pill warn" title="Sin .env de Firebase: los equipos se guardan en este navegador">modo local</span>}
          {firebaseEnabled && user && (
            <>
              {isAdmin && (
                <NavLink to="/coach" className="pill coach-pill" title="Panel del coach">
                  Coach
                </NavLink>
              )}
              <span className="muted small">{user.name}</span>
              <button className="btn ghost small" onClick={logout}>
                Salir
              </button>
            </>
          )}
          {firebaseEnabled && !user && (
            <NavLink to="/login" className="btn small">
              Entrar
            </NavLink>
          )}
        </div>
      </header>

      <main className="content">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/rankings" element={<Rankings />} />
          <Route path="/rankings/:leagueId" element={<Rankings />} />
          <Route path="/pokedex" element={<Pokedex />} />
          <Route path="/pokemon/:id" element={<PokemonDetail />} />
          <Route path="/ivs" element={<IVCalc />} />
          <Route path="/ivs/:id" element={<IVCalc />} />
          <Route path="/equipos" element={<RequireUser><Teams /></RequireUser>} />
          <Route path="/equipos/:teamId" element={<RequireUser><TeamEditor /></RequireUser>} />
          <Route path="/coach" element={<RequireUser><CoachPanel /></RequireUser>} />
          <Route path="/novedades" element={<Novedades />} />
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<p>Página no encontrada.</p>} />
        </Routes>
      </main>

      <nav className="bottomnav">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/'}>
            <span className="nav-icon">{n.icon}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function RequireUser({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Cargando…</p>;
  if (!user) return <Login />;
  return <>{children}</>;
}

import { NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './lib/auth';
import { firebaseEnabled } from './lib/firebase';
import Home from './pages/Home';
import Hub from './pages/Hub';
import UpdateBanner from './components/UpdateBanner';
import AccessGate from './pages/AccessGate';
import Rankings from './pages/Rankings';
import Pokedex from './pages/Pokedex';
import PokemonDetail from './pages/PokemonDetail';
import IVCalc from './pages/IVCalc';
import Teams from './pages/Teams';
import TeamEditor from './pages/TeamEditor';
import Login from './pages/Login';
import CoachPanel from './pages/CoachPanel';
import Novedades from './pages/Novedades';
import Profile from './pages/Profile';
import TypeChart from './pages/TypeChart';
import Tournaments from './pages/Tournaments';
import TournamentDetail from './pages/TournamentDetail';
import Exams from './pages/Exams';
import ExamEditor from './pages/ExamEditor';
import ExamView from './pages/ExamView';
import ExamGrade from './pages/ExamGrade';
import Liga from './pages/Liga';
import LigaReglas from './pages/LigaReglas';
import LigaAdmin from './pages/LigaAdmin';
import LigaSession from './pages/LigaSession';
import LigaRetos from './pages/LigaRetos';
import { Inicio as PpInicio, Sellos as PpSellos, Boveda as PpBoveda, Aliados as PpAliados, Perfil as PpPerfil } from './pages/passport/Trainer';
import AdminScan from './pages/passport/AdminScan';
import AdminPending from './pages/passport/AdminPending';
import AdminInventory from './pages/passport/AdminInventory';
import AdminPvp from './pages/passport/AdminPvp';

const NAV = [
  { to: '/pvp', label: 'Inicio', icon: '🏠' },
  { to: '/rankings', label: 'Rankings', icon: '🏆' },
  { to: '/pokedex', label: 'Pokédex', icon: '📖' },
  { to: '/ivs', label: 'IVs', icon: '🧮' },
  { to: '/equipos', label: 'Equipos', icon: '🛡️' },
  { to: '/torneos', label: 'Torneos', icon: '🏟️' },
  { to: '/liga', label: 'Liga', icon: '🏅' },
];
const PASSPORT_NAV = [
  { to: '/pasaporte', label: 'Inicio', icon: '🏠', end: true },
  { to: '/pasaporte/sellos', label: 'Sellos', icon: '⭐' },
  { to: '/pasaporte/boveda', label: 'Bóveda', icon: '🎁' },
  { to: '/pasaporte/aliados', label: 'Aliados', icon: '🤝' },
  { to: '/pasaporte/perfil', label: 'Perfil', icon: '👤' },
];
const ADMIN_NAV = [
  { to: '/pasaporte/admin', label: 'Escanear', icon: '📷', end: true },
  { to: '/pasaporte/admin/pendientes', label: 'Pendientes', icon: '📋' },
  { to: '/pasaporte/admin/inventario', label: 'Inventario', icon: '📦' },
  { to: '/pasaporte/admin/pvp', label: 'PvP', icon: '⚔️' },
];

export default function App() {
  const { user, logout, isAdmin, needsProfile, approved } = useAuth();
  const { pathname } = useLocation();
  const section = pathname === '/' || pathname === '/login' ? 'hub' : pathname.startsWith('/pasaporte') ? 'pasaporte' : 'pvp';
  const gated = firebaseEnabled && !!user && !needsProfile && !approved;
  return (
    <div className={`app${section === 'pasaporte' ? ' pp' : ''}`}>
      <header className="topbar">
        <NavLink to="/" className="brand">
          <img src="/apple-touch-icon.png" alt="" className="brand-logo" />
          PvP Academy
        </NavLink>
        <div className="topbar-user">
          {section !== 'hub' && !gated && (
            <NavLink to="/" className="pill" title="Cambiar de sección">
              {section === 'pvp' ? '⚔️ PvP' : '🛂 Pasaporte'} ⇄
            </NavLink>
          )}
          {!firebaseEnabled && <span className="pill warn" title="Sin .env de Firebase: los equipos se guardan en este navegador">modo local</span>}
          {firebaseEnabled && user && (
            <>
              {isAdmin && (
                <NavLink to="/coach" className="pill coach-pill" title="Panel del coach">
                  Coach
                </NavLink>
              )}
              <NavLink to="/perfil" className="muted small" title="Mi perfil">
                {user.name}
              </NavLink>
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

      <UpdateBanner />
      <main className="content">
        {needsProfile ? (
          <Profile first />
        ) : gated ? (
          <AccessGate />
        ) : (
        <Routes>
          <Route path="/" element={<Hub />} />
          <Route path="/pvp" element={<Home />} />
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
          <Route path="/tipos" element={<TypeChart />} />
          <Route path="/torneos" element={<RequireUser><Tournaments /></RequireUser>} />
          <Route path="/torneos/:tid" element={<RequireUser><TournamentDetail /></RequireUser>} />
          <Route path="/liga" element={<RequireUser><Liga /></RequireUser>} />
          <Route path="/liga/reglas" element={<RequireUser><LigaReglas /></RequireUser>} />
          <Route path="/liga/retos" element={<RequireUser><LigaRetos /></RequireUser>} />
          <Route path="/liga/admin" element={<RequireUser><LigaAdmin /></RequireUser>} />
          <Route path="/liga/sesion/nueva" element={<RequireUser><LigaSession /></RequireUser>} />
          <Route path="/liga/sesion/:sid" element={<RequireUser><LigaSession /></RequireUser>} />
          <Route path="/pasaporte" element={<RequireUser><PpInicio /></RequireUser>} />
          <Route path="/pasaporte/sellos" element={<RequireUser><PpSellos /></RequireUser>} />
          <Route path="/pasaporte/boveda" element={<RequireUser><PpBoveda /></RequireUser>} />
          <Route path="/pasaporte/aliados" element={<RequireUser><PpAliados /></RequireUser>} />
          <Route path="/pasaporte/perfil" element={<RequireUser><PpPerfil /></RequireUser>} />
          <Route path="/pasaporte/admin" element={<RequireUser><AdminScan /></RequireUser>} />
          <Route path="/pasaporte/admin/pendientes" element={<RequireUser><AdminPending /></RequireUser>} />
          <Route path="/pasaporte/admin/pvp" element={<RequireUser><AdminPvp /></RequireUser>} />
          <Route path="/pasaporte/admin/inventario" element={<RequireUser><AdminInventory /></RequireUser>} />
          <Route path="/examenes" element={<RequireUser><Exams /></RequireUser>} />
          <Route path="/examenes/nuevo" element={<RequireUser><ExamEditor /></RequireUser>} />
          <Route path="/examenes/:eid" element={<RequireUser><ExamView /></RequireUser>} />
          <Route path="/examenes/:eid/editar" element={<RequireUser><ExamEditor /></RequireUser>} />
          <Route path="/examenes/:eid/calificar/:uid" element={<RequireUser><ExamGrade /></RequireUser>} />
          <Route path="/login" element={<Login />} />
          <Route path="/perfil" element={<RequireUser><Profile /></RequireUser>} />
          <Route path="*" element={<p>Página no encontrada.</p>} />
        </Routes>
        )}
      </main>

      {section !== 'hub' && !gated && (
      <nav className="bottomnav">
        {(section === 'pasaporte' ? (isAdmin && pathname.startsWith('/pasaporte/admin') ? ADMIN_NAV : PASSPORT_NAV) : NAV).map((n) => (
          <NavLink key={n.to} to={n.to} end={n.to === '/pvp' || (n as { end?: boolean }).end === true}>
            <span className="nav-icon">{n.icon}</span>
            <span>{n.label}</span>
          </NavLink>
        ))}
      </nav>
      )}
    </div>
  );
}

function RequireUser({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <p className="muted">Cargando…</p>;
  if (!user) return <Login />;
  return <>{children}</>;
}

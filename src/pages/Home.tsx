import { useState } from 'react';
import { Link } from 'react-router-dom';
import { fmtDate, useChangelog } from '../lib/data';
import { useAuth } from '../lib/auth';
import { lastSeen, markSeen, summarize } from '../lib/news';

export default function Home() {
  const { user } = useAuth();
  const { data: log } = useChangelog();
  const [seen, setSeen] = useState(lastSeen);
  const latest = log?.[0];
  const showNews = latest && !latest.firstSync && latest.date > seen;
  return (
    <div className="stack">
      <section className="card hero">
        <h1>¡Hola{user ? `, ${user.name}` : ''}! 👋</h1>
        <p>Tu academia de PvP de Pokémon GO: revisa el meta, calcula tus IVs y arma equipos con el grupo.</p>
      </section>

      {showNews && (
        <section className="card news">
          <div className="row-between">
            <strong>📰 Datos actualizados el {fmtDate(latest.date)}</strong>
            <button
              className="btn ghost small"
              aria-label="Ocultar aviso"
              onClick={() => {
                markSeen(latest.date);
                setSeen(latest.date);
              }}
            >
              ✕
            </button>
          </div>
          <ul className="changes small">
            {summarize(latest).map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <Link to="/novedades" className="small">
            Ver el detalle →
          </Link>
        </section>
      )}

      <div className="grid2">
        <Link to="/rankings" className="card tile">
          <span className="tile-icon">🏆</span>
          <strong>Rankings</strong>
          <span className="muted small">Mejores Pokémon y ataques por liga y copa temática</span>
        </Link>
        <Link to="/ivs" className="card tile">
          <span className="tile-icon">🧮</span>
          <strong>Calculadora de IVs</strong>
          <span className="muted small">Rank 1 y qué tan bueno es tu Pokémon</span>
        </Link>
        <Link to="/equipos" className="card tile">
          <span className="tile-icon">🛡️</span>
          <strong>Equipos</strong>
          <span className="muted small">Arma, guarda y comparte tus equipos</span>
        </Link>
        <Link to="/pokedex" className="card tile">
          <span className="tile-icon">📖</span>
          <strong>Pokédex PvP</strong>
          <span className="muted small">Stats y movimientos con datos de PvP</span>
        </Link>
        <Link to="/liga" className="card tile">
          <span className="tile-icon">🏅</span>
          <strong>Liga · Segunda Temporada</strong>
          <span className="muted small">Clasificación, tus puntos y cómo se puntúa</span>
        </Link>
        <Link to="/examenes" className="card tile">
          <span className="tile-icon">📝</span>
          <strong>Exámenes</strong>
          <span className="muted small">Presenta tus exámenes y mira tus puntos</span>
        </Link>
        <Link to="/tipos" className="card tile">
          <span className="tile-icon">🎨</span>
          <strong>Tabla de tipos</strong>
          <span className="muted small">Debilidades y resistencias de cualquier tipo o combinación</span>
        </Link>
        <Link to="/novedades" className="card tile">
          <span className="tile-icon">📰</span>
          <strong>Novedades</strong>
          <span className="muted small">Copas nuevas, temporadas y cambios del meta</span>
        </Link>
      </div>
    </div>
  );
}

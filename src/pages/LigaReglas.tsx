import { Link } from 'react-router-dom';
import { CAPS, MAX_TOTAL, RULES } from '../lib/season';

/** Las reglas oficiales de la Segunda Temporada, explicadas para los jugadores. */
export default function LigaReglas() {
  return (
    <div className="stack">
      <Link to="/liga" className="btn ghost small" style={{ alignSelf: 'flex-start' }}>
        ← Liga
      </Link>
      <h2>Cómo se puntúa</h2>
      <p className="muted small">
        GoBaqSquad Academy — Segunda Temporada · 9 de diciembre de 2026 al 28 de febrero de 2027 · {RULES.sessions} sesiones. Máximo {MAX_TOTAL} puntos. Ganar torneos semanales no garantiza ganar la
        temporada: la clasificación premia el desempeño integral.
      </p>

      <section className="card stack-sm">
        <h3>Constancia · {CAPS.constancia} puntos</h3>
        <p className="small">
          Cada sesión a la que asistes vale {RULES.perSession} puntos. Si asistes a las {RULES.sessions}, ganas {RULES.fullAttendanceBonus} puntos más. Faltar no resta.
        </p>
        <p className="muted small">Constancia = (sesiones asistidas × 3) + 4 si asististe a las 12.</p>
      </section>

      <section className="card stack-sm">
        <h3>Formación · {CAPS.formacion} puntos</h3>
        <p className="small">
          Cada sesión tiene un taller evaluado de 0 a 5. Se evalúan la comprensión del tema, la atención y participación, la identificación de situaciones, la toma de decisiones y la aplicación de los
          conocimientos. No hay puntos de recuperación ni reemplazo de notas.
        </p>
        <p className="muted small">Formación = (suma de las notas de los 12 talleres / 60) × 20. Una nota de 5 en un taller aporta 1,67 puntos.</p>
      </section>

      <section className="card stack-sm">
        <h3>Competencia · {CAPS.competencia} puntos</h3>
        <p className="small">
          12 torneos semanales. El 1.º lugar suma 3 Match Points, el 2.º suma 2, el 3.º suma 1 y del 4.º en adelante, 0. Cuentan tus {RULES.bestTournaments} mejores resultados; los demás quedan en tu historial.
        </p>
      </section>

      <section className="card stack-sm">
        <h3>Checkpoints · {CAPS.checkpoints} puntos</h3>
        <p className="small">
          <strong>League Challenge</strong> (3 en la temporada): 1.º, 2 puntos; 2.º, 1 punto; después, 0. Máximo 6.
        </p>
        <p className="small">
          <strong>League Cup</strong>: 1.º, 4 puntos; 2.º, 3; 3.º, 2; 4.º, 1; después, 0. Máximo 4.
        </p>
        <p className="muted small">Fechas previstas: Challenge del 27 de diciembre, del 31 de enero y del 14 de febrero; League Cup, el penúltimo fin de semana de febrero (por confirmar). Los participantes externos aparecen en los resultados pero no reciben puntos de la liga.</p>
      </section>

      <section className="card stack-sm">
        <h3>Desempates</h3>
        <ol className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>
          <li>Mayor puntuación en Competencia.</li>
          <li>Mayor puntuación en Formación.</li>
          <li>Mayor puntuación en Constancia.</li>
          <li>Mejor resultado en la League Cup.</li>
        </ol>
      </section>

      <section className="card stack-sm">
        <h3>Transparencia</h3>
        <p className="small">
          Solo cuentan las sesiones publicadas. Si hay que corregir algo, el cambio queda registrado con quién lo hizo, qué cambió y por qué. Los ajustes manuales se muestran aparte de lo calculado automáticamente
          y nunca superan el máximo de cada categoría.
        </p>
      </section>
    </div>
  );
}

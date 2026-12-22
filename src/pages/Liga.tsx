import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { firebaseEnabled } from '../lib/firebase';
import { CATEGORIES, CATEGORY_ES, MAX_TOTAL, RULES } from '../lib/season';
import { useMyEnrollment, useProgress, useSeason, useStandingsDoc, type ProgressDoc } from '../lib/seasonData';
import { fmtDay } from '../lib/seasonBundle';
import { Loading } from '../components/ui';
import EnrollmentCard from '../components/liga/EnrollmentCard';

const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Liga: clasificación general de la Segunda Temporada y el desglose de cada jugador. */
export default function Liga() {
  const { user, isStaff } = useAuth();
  const { data: season } = useSeason();
  const { data: st, error } = useStandingsDoc();
  const { data: me } = useProgress(user?.uid);
  const { data: enrollment } = useMyEnrollment(user?.uid);

  if (!firebaseEnabled) return <p className="muted">La liga necesita Firebase (no funciona en modo local).</p>;
  if (season === null || st === null) return <Loading error={error} />;

  const published = st?.publishedSessions ?? 0;
  return (
    <div className="stack">
      <section className="card stack-sm">
        <h2>{season?.name ?? 'GoBaqSquad Academy — Segunda Temporada'}</h2>
        <span className="muted small">
          {fmtDay(season?.startDate ?? '2026-12-09')} al {fmtDay(season?.endDate ?? '2027-02-28')} · {RULES.sessions} sesiones · {MAX_TOTAL} puntos
        </span>
        <div className="bar" aria-label="Sesiones publicadas">
          <div style={{ width: `${(published / RULES.sessions) * 100}%` }} />
        </div>
        <span className="small">
          {published} de {RULES.sessions} sesiones publicadas
        </span>
        <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.5rem' }}>
          <Link to="/liga/reglas" className="btn ghost small">
            Cómo se puntúa
          </Link>
          <Link to="/liga/retos" className="btn ghost small">
            Retos especiales
          </Link>
          <Link to="/examenes" className="btn ghost small">
            Exámenes
          </Link>
          {isStaff && (
            <Link to="/liga/admin" className="btn small">
              Administrar
            </Link>
          )}
        </div>
      </section>

      <EnrollmentCard />
      {/* Quien no está inscrito (pendiente, retirado o rechazado) no ve puntuación de la liga */}
      {me && enrollment?.status === 'inscrito' && <MyProgress me={me} />}

      <section className="card stack-sm">
        <h3>Clasificación general</h3>
        {!st || st.rows.length === 0 ? (
          <p className="muted small">Todavía no hay una clasificación publicada. Aparece cuando se publica la primera sesión.</p>
        ) : (
          <table className="mtable league-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Jugador</th>
                <th title="Constancia (máx. 40)">Con</th>
                <th title="Formación (máx. 20)">For</th>
                <th title="Competencia (máx. 30)">Com</th>
                <th title="Checkpoints (máx. 10)">Che</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {st.rows.map((r) => (
                <tr key={r.uid} className={r.uid === user?.uid ? 'me' : ''}>
                  <td>
                    {r.rank}
                    {r.tie && <span title="Empate en todos los criterios">=</span>}
                  </td>
                  <td className="swiss-name">{r.name}</td>
                  <td>{num(r.constancia)}</td>
                  <td>{num(r.formacion)}</td>
                  <td>{num(r.competencia)}</td>
                  <td>{num(r.checkpoints)}</td>
                  <td>
                    <strong>{num(r.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="muted small">
          Con = Constancia (40) · For = Formación (20) · Com = Competencia (30) · Che = Checkpoints (10). Empates: Competencia, Formación, Constancia y mejor resultado en la League Cup.
          {st && ` Actualizada el ${new Date(st.computedAt).toLocaleDateString('es')}.`}
        </p>
      </section>
    </div>
  );
}

/** Desglose de un jugador: lo calculado, los ajustes manuales y de dónde sale cada punto. */
function MyProgress({ me }: { me: ProgressDoc }) {
  return (
    <section className="card stack-sm mybattle">
      <div className="row-between">
        <h3>Mi puntuación</h3>
        <span className="pill">
          Puesto {me.rank}
          {me.tie ? ' (empate)' : ''}
        </span>
      </div>
      <p className="big">
        {num(me.total)} <span className="muted small">/ {MAX_TOTAL}</span>
      </p>
      {CATEGORIES.map((c) => {
        const v = me.categories[c];
        return (
          <div key={c} className="catrow">
            <div className="row-between">
              <strong className="small">{CATEGORY_ES[c]}</strong>
              <span className="small">
                <strong>{num(v.final)}</strong> / {v.cap}
              </span>
            </div>
            <div className="bar">
              <div style={{ width: `${(v.final / v.cap) * 100}%` }} />
            </div>
            <span className="muted small">
              Calculado: {num(v.auto)}
              {v.manual !== 0 && (
                <>
                  {' '}
                  · <span className="manual-tag">Ajuste manual: {v.manual > 0 ? '+' : ''}
                    {num(v.manual)}</span>
                </>
              )}
              {v.clamped && ' · limitado por el máximo'}
            </span>
          </div>
        );
      })}

      <details>
        <summary className="small">Ver el detalle</summary>
        <div className="stack-sm" style={{ marginTop: '.5rem' }}>
          <h4>Sesiones</h4>
          {me.detail.sessions.length === 0 && <p className="muted small">Todavía no hay sesiones publicadas.</p>}
          <ul className="changes small">
            {me.detail.sessions.map((s) => (
              <li key={s.number}>
                Sesión {s.number} · {fmtDay(s.date)}: {s.present ? '✅ asististe' : '❌ ausente'}
                {s.present && (s.grade === null ? ' · sin nota de taller' : ` · taller ${num(s.grade)}/5`)}
              </li>
            ))}
          </ul>
          <p className="muted small">
            Asististe a {me.detail.attended} de {me.detail.publishedSessions} sesiones publicadas.{me.detail.fullAttendanceBonus ? ' Bono de asistencia perfecta incluido.' : ''}
          </p>
          <h4>Torneos semanales</h4>
          {me.detail.tournaments.length === 0 ? (
            <p className="muted small">Todavía no tienes resultados de torneos.</p>
          ) : (
            <ul className="changes small">
              {me.detail.tournaments.map((t) => (
                <li key={t.number} style={t.counted ? undefined : { opacity: 0.6 }}>
                  Sesión {t.number}: puesto {t.position} → {t.mp} {t.mp === 1 ? 'punto' : 'puntos'}
                  {t.manualMp && ' (manual)'}
                  {t.counted ? '' : ' · descartado (cuentan tus 10 mejores)'}
                </li>
              ))}
            </ul>
          )}
          <h4>Checkpoints</h4>
          {me.detail.checkpoints.length === 0 ? (
            <p className="muted small">Todavía no hay Checkpoints publicados.</p>
          ) : (
            <ul className="changes small">
              {me.detail.checkpoints.map((c) => (
                <li key={c.id}>
                  {c.label}: {c.position === null ? 'no participaste' : `puesto ${c.position}`} → {c.points} {c.points === 1 ? 'punto' : 'puntos'}
                </li>
              ))}
            </ul>
          )}
          {me.adjustments.length > 0 && (
            <>
              <h4>Ajustes manuales</h4>
              <ul className="changes small">
                {me.adjustments.map((a, i) => (
                  <li key={i}>
                    <span className="manual-tag">
                      {CATEGORY_ES[a.category]} {a.delta > 0 ? '+' : ''}
                      {num(a.delta)}
                    </span>{' '}
                    {a.reason}
                    {a.exception && ' · excepción'} <span className="muted">({new Date(a.at).toLocaleDateString('es')}, {a.byName})</span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </details>
    </section>
  );
}

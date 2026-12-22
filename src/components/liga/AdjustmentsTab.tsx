import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { CAPS, CATEGORIES, CATEGORY_ES, checkAdjustment, computeSeason, type Category } from '../../lib/season';
import { addAdjustment, type AdjustmentDoc } from '../../lib/seasonData';
import type { useSeasonBundle } from '../../lib/seasonBundle';

type B = ReturnType<typeof useSeasonBundle>;
const num = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');

/** Ajustes manuales de puntos: controlados, con motivo, auditables y sin pasar el máximo de cada categoría. */
export default function AdjustmentsTab({ b }: { b: B }) {
  const { user } = useAuth();
  const { roster, sessions, checkpoints, adjustments } = b.bundle!;
  const active = roster.filter((p) => p.active);
  const [uid, setUid] = useState('');
  const [category, setCategory] = useState<Category>('formacion');
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [exception, setException] = useState(false);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const rows = useMemo(() => computeSeason({ players: active, sessions, checkpoints, adjustments }).rows, [active, sessions, checkpoints, adjustments]);
  const row = rows.find((r) => r.uid === uid);
  const d = Number(delta);
  const check = row && delta !== '' && Number.isFinite(d) ? checkAdjustment(row.categories[category].auto, row.categories[category].manual, d, category) : undefined;

  const submit = async () => {
    setMsg('');
    if (!row) return setMsg('⚠️ Elige un jugador.');
    if (delta === '' || !Number.isFinite(d) || d === 0) return setMsg('⚠️ Escribe cuántos puntos se suman o restan (distinto de 0).');
    if (!reason.trim()) return setMsg('⚠️ El motivo es obligatorio: queda en el historial.');
    if (exception && reason.trim().length < 10) return setMsg('⚠️ Una excepción a una regla necesita una justificación clara (al menos 10 caracteres).');
    if (!check?.ok) return setMsg(`⚠️ ${check && !check.ok ? check.error : 'Revisa el valor.'}`);
    setBusy(true);
    try {
      const now = Date.now();
      const a: Omit<AdjustmentDoc, 'id'> = { uid, category, delta: d, reason: reason.trim(), exception, by: user!.uid, byName: user!.name, at: now };
      const id = await addAdjustment(a, {
        at: now, by: user!.uid, byName: user!.name, action: 'ajuste manual', category, playerUid: uid, playerName: row.name, field: 'puntos manuales',
        before: row.categories[category].manual, after: Math.round((row.categories[category].manual + d) * 100) / 100, reason: reason.trim(), exception,
      });
      await b.republish({ adjustments: [{ ...a, id }, ...adjustments] });
      setDelta('');
      setReason('');
      setException(false);
      setMsg('✅ Ajuste registrado y clasificación actualizada.');
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const revert = async (a: AdjustmentDoc) => {
    const why = prompt('Motivo de la reversión:');
    if (!why?.trim()) return;
    setBusy(true);
    try {
      const now = Date.now();
      const r = rows.find((x) => x.uid === a.uid);
      const inv: Omit<AdjustmentDoc, 'id'> = { uid: a.uid, category: a.category, delta: -a.delta, reason: `Reversión: ${why.trim()} (ajuste original: ${a.reason})`, exception: false, by: user!.uid, byName: user!.name, at: now };
      const id = await addAdjustment(inv, {
        at: now, by: user!.uid, byName: user!.name, action: 'ajuste manual (reversión)', category: a.category, playerUid: a.uid, playerName: r?.name ?? a.uid, field: 'puntos manuales',
        before: r?.categories[a.category].manual, after: Math.round(((r?.categories[a.category].manual ?? 0) - a.delta) * 100) / 100, reason: why.trim(),
      });
      await b.republish({ adjustments: [{ ...inv, id }, ...adjustments] });
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card stack-sm">
        <h3>Ajuste manual de puntos</h3>
        <p className="muted small">
          Para corregir una nota, una asistencia o una posición, edita la sesión o el Checkpoint (el cambio queda en el historial). Aquí agregas o quitas puntos directamente: se suman a lo calculado, se muestran aparte y no pueden pasar el máximo de la categoría.
        </p>
        <label className="field">
          <span className="small">Jugador</span>
          <select value={uid} onChange={(e) => setUid(e.target.value)} aria-label="Jugador del ajuste">
            <option value="">Elige un jugador…</option>
            {active.map((p) => (
              <option key={p.uid} value={p.uid}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.8rem' }}>
          <label className="field">
            <span className="small">Categoría</span>
            <select value={category} onChange={(e) => setCategory(e.target.value as Category)} aria-label="Categoría del ajuste">
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_ES[c]} (máx. {CAPS[c]})
                </option>
              ))}
            </select>
          </label>
          <label className="field" style={{ maxWidth: '8rem' }}>
            <span className="small">Puntos (+ o −)</span>
            <input type="number" step={0.5} value={delta} onChange={(e) => setDelta(e.target.value)} aria-label="Puntos del ajuste" />
          </label>
        </div>
        {row && (
          <p className="small">
            {CATEGORY_ES[category]} de {row.name}: calculado <strong>{num(row.categories[category].auto)}</strong> · ajuste manual actual <strong>{num(row.categories[category].manual)}</strong>
            {check?.ok && (
              <>
                {' '}
                → quedaría en <strong>{num(check.final)}</strong> / {CAPS[category]}
              </>
            )}
          </p>
        )}
        {check && !check.ok && <p className="error small">⚠️ {check.error}</p>}
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (obligatorio)" aria-label="Motivo del ajuste" />
        <label className="check small">
          <input type="checkbox" checked={exception} onChange={(e) => setException(e.target.checked)} />
          Es una excepción a una regla (queda marcada y justificada en el historial)
        </label>
        {msg && <p className={msg.startsWith('✅') ? 'small' : 'error small'}>{msg}</p>}
        <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={submit}>
          Registrar ajuste
        </button>
      </section>

      <section className="card stack-sm">
        <h3>Desglose por jugador</h3>
        <p className="muted small">De dónde sale cada puntuación: lo calculado automáticamente y, aparte, los ajustes manuales.</p>
        <div style={{ overflowX: 'auto' }}>
          <table className="mtable league-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Jugador</th>
                {CATEGORIES.map((c) => (
                  <th key={c}>{CATEGORY_ES[c].slice(0, 3)}</th>
                ))}
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.uid}>
                  <td>{r.rank}</td>
                  <td className="swiss-name">{r.name}</td>
                  {CATEGORIES.map((c) => (
                    <td key={c} title={`${CATEGORY_ES[c]}: calculado ${num(r.categories[c].auto)}, ajuste manual ${num(r.categories[c].manual)}`}>
                      {num(r.categories[c].auto)}
                      {r.categories[c].manual !== 0 && (
                        <span className="manual-tag">
                          {' '}
                          {r.categories[c].manual > 0 ? '+' : ''}
                          {num(r.categories[c].manual)}
                        </span>
                      )}
                    </td>
                  ))}
                  <td>
                    <strong>{num(r.total)}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack-sm">
        <h3>Ajustes registrados ({adjustments.length})</h3>
        {adjustments.length === 0 && <p className="muted small">Todavía no hay ajustes manuales.</p>}
        {adjustments.map((a) => (
          <div key={a.id} className="audititem">
            <div className="row-between">
              <strong className="small">
                {rows.find((r) => r.uid === a.uid)?.name ?? a.uid} · {CATEGORY_ES[a.category]}{' '}
                <span className="manual-tag">
                  {a.delta > 0 ? '+' : ''}
                  {num(a.delta)}
                </span>
                {a.exception && <span className="pill warn"> excepción</span>}
              </strong>
              <button className="btn ghost small" disabled={busy} onClick={() => revert(a)}>
                Revertir
              </button>
            </div>
            <div className="small">{a.reason}</div>
            <div className="small muted">
              {new Date(a.at).toLocaleString('es')} · {a.byName}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

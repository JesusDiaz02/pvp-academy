import { useState } from 'react';
import { useAuth } from '../../lib/auth';
import { cupPointsOf, challengePointsOf, diffCheckpoint, entriesIssue, type EventStatus } from '../../lib/season';
import { saveCheckpoint, type AuditEntry, type CheckpointDoc, type RosterPlayer } from '../../lib/seasonData';
import { fmtDay, type useSeasonBundle } from '../../lib/seasonBundle';
import EntryEditor from './EntryEditor';

type B = ReturnType<typeof useSeasonBundle>;

/** League Challenge (3) y League Cup (1): fechas editables, resultados y publicación. */
export default function CheckpointsTab({ b }: { b: B }) {
  const { checkpoints, roster } = b.bundle!;
  return (
    <div className="stack">
      <p className="muted small">
        League Challenge: 1.º 2 puntos, 2.º 1 punto (máx. 6 en total). League Cup: 1.º 4, 2.º 3, 3.º 2, 4.º 1 (máx. 4). La posición es la real del evento: los externos ocupan su lugar pero no reciben puntos.
      </p>
      {checkpoints.map((c) => (
        <Card key={c.id} c={c} roster={roster} b={b} />
      ))}
    </div>
  );
}

function Card({ c, roster, b }: { c: CheckpointDoc; roster: RosterPlayer[]; b: B }) {
  const { user } = useAuth();
  const [draft, setDraft] = useState<CheckpointDoc>(structuredClone(c));
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pointsOf = c.type === 'cup' ? cupPointsOf : challengePointsOf;

  const save = async () => {
    setMsg('');
    if (draft.published && draft.status !== 'jugado') return setMsg('⚠️ Para publicar, marca el evento como jugado.');
    if (draft.status === 'jugado') {
      if (draft.entries.length === 0) return setMsg('⚠️ Está marcado como jugado pero no tiene resultados.');
      const issue = entriesIssue(draft.entries);
      if (issue) return setMsg(`⚠️ ${issue}`);
    }
    const correcting = c.published; // ya era oficial: es una corrección
    if (correcting && !reason.trim()) return setMsg('⚠️ Escribe el motivo de la corrección: queda en el historial.');
    setBusy(true);
    try {
      const now = Date.now();
      const base = { at: now, by: user!.uid, byName: user!.name };
      const audits: AuditEntry[] = [];
      if (correcting) {
        for (const ch of diffCheckpoint(c, draft)) audits.push({ ...base, action: 'corrección', category: ch.category, playerUid: ch.playerUid, playerName: ch.playerName, field: ch.field, before: ch.before, after: ch.after, reason: reason.trim() });
        if (!draft.published) audits.push({ ...base, action: 'despublicación', category: 'checkpoints', field: draft.label, reason: reason.trim() });
      }
      if (draft.published && !c.published) audits.push({ ...base, action: 'publicación', category: 'checkpoints', field: draft.label, reason: 'Se publican los resultados del Checkpoint.' });
      const next: CheckpointDoc = { ...draft, entries: draft.status === 'jugado' ? draft.entries : [], updatedAt: now };
      await saveCheckpoint(next, audits);
      if (next.published || c.published) await b.republish({ checkpoints: b.bundle!.checkpoints.map((x) => (x.id === next.id ? next : x)) });
      setReason('');
      setMsg('✅ Guardado.');
    } catch (e) {
      setMsg(`⚠️ ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card stack-sm">
      <div className="row-between">
        <h3>{c.label}</h3>
        <span className={`pill ${c.published ? 'up' : ''}`}>{c.published ? 'Publicado' : 'Sin publicar'}</span>
      </div>
      <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.8rem' }}>
        <label className="field">
          <span className="small">Fecha {draft.date ? `(${fmtDay(draft.date)})` : '(por confirmar)'}</span>
          <input type="date" value={draft.date ?? ''} onChange={(e) => setDraft({ ...draft, date: e.target.value || null })} aria-label={`Fecha de ${c.label}`} />
        </label>
        <label className="field">
          <span className="small">Estado</span>
          <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value as EventStatus, ...(e.target.value !== 'jugado' ? { published: false } : {}) })} aria-label={`Estado de ${c.label}`}>
            <option value="pendiente">Pendiente</option>
            <option value="jugado">Jugado</option>
            <option value="cancelado">Cancelado</option>
          </select>
        </label>
      </div>
      {draft.status === 'jugado' && <EntryEditor entries={draft.entries} roster={roster} pointsOf={pointsOf} onChange={(entries) => setDraft({ ...draft, entries })} />}
      <label className="check small">
        <input type="checkbox" checked={draft.published} disabled={draft.status !== 'jugado'} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} aria-label={`Publicar ${c.label}`} />
        Publicar resultados (cuentan en la clasificación)
      </label>
      {c.published && (
        <label className="field">
          <span className="small">Motivo de la corrección (obligatorio, queda en el historial)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} aria-label={`Motivo de la corrección de ${c.label}`} />
        </label>
      )}
      {msg && <p className={msg.startsWith('✅') ? 'small' : 'error small'}>{msg}</p>}
      <button className="btn" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={save} aria-label={`Guardar ${c.label}`}>
        Guardar
      </button>
    </section>
  );
}

import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { useCoaches, useProfiles, useTeachers } from '../../lib/roles';
import { ENROLLMENT_STATUS_ES, type EnrollmentStatus } from '../../lib/season';
import { setEnrollmentByAdmin, useEnrollments, type EnrollmentDoc, type RosterPlayer } from '../../lib/seasonData';
import { fmtDay, todayIso, type useSeasonBundle } from '../../lib/seasonBundle';
import { Loading } from '../ui';

type B = ReturnType<typeof useSeasonBundle>;
type Filter = 'todos' | EnrollmentStatus | 'no inscrito';
const toRoster = (e: Pick<EnrollmentDoc, 'uid' | 'name' | 'status' | 'enrolledAt' | 'enrolledDate'>): RosterPlayer => ({ uid: e.uid, name: e.name, active: e.status === 'inscrito', status: e.status, enrolledAt: e.enrolledAt, enrolledDate: e.enrolledDate });
const dayOf = (t?: number) => (t ? todayIsoOf(t) : undefined);
const todayIsoOf = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Inscripciones a la temporada: quién pidió participar, quién está inscrito, pendientes y retirados. */
export default function EnrollmentsTab({ b }: { b: B }) {
  const { user } = useAuth();
  const { data: enrollments, error } = useEnrollments();
  const { items: profiles } = useProfiles();
  const { items: coaches } = useCoaches();
  const { items: teachers } = useTeachers();
  const [filter, setFilter] = useState<Filter>('todos');
  const [q, setQ] = useState('');
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState<string>();
  const [editStatus, setEditStatus] = useState<EnrollmentStatus>('inscrito');
  const [editDate, setEditDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const staffIds = useMemo(() => new Set([...(coaches ?? []), ...(teachers ?? [])].map((c) => c.uid)), [coaches, teachers]);
  if (!enrollments || !profiles) return <Loading error={error} />;

  const byUid = new Map(enrollments.map((e) => [e.uid, e]));
  const shown = (p: { nickname?: string; name: string }) => p.nickname || p.name;
  const count = (s: EnrollmentStatus) => enrollments.filter((e) => e.status === s).length;
  const rows = profiles
    .map((p) => ({ p, e: byUid.get(p.uid) }))
    .filter(({ p, e }) => (filter === 'todos' || (filter === 'no inscrito' ? !e : e?.status === filter)) && (shown(p).toLowerCase().includes(q.toLowerCase()) || (p.email ?? '').toLowerCase().includes(q.toLowerCase())))
    .sort((a, z) => (a.e?.status === 'pendiente' ? 0 : 1) - (z.e?.status === 'pendiente' ? 0 : 1) || shown(a.p).localeCompare(shown(z.p)));

  /** Aplica un cambio, deja su registro y actualiza la clasificación (lo valida el administrador al hacerlo). */
  const apply = async (p: { uid: string; nickname?: string; name: string }, e: EnrollmentDoc | undefined, patch: { status: EnrollmentStatus; enrolledDate?: string }, needReason: boolean, defaultReason: string) => {
    setMsg('');
    if (needReason && !reason.trim()) return setMsg('⚠️ Escribe el motivo (arriba): queda en el historial.');
    setBusy(true);
    try {
      const target = { uid: p.uid, name: shown(p) };
      await setEnrollmentByAdmin(target, e, patch, reason.trim() || defaultReason, { uid: user!.uid, name: user!.name });
      const next: RosterPlayer = toRoster({
        uid: p.uid,
        name: target.name,
        status: patch.status,
        enrolledAt: e?.enrolledAt ?? (patch.status === 'inscrito' ? Date.now() : undefined),
        enrolledDate: patch.enrolledDate ?? e?.enrolledDate ?? (e ? e.requestedDate : undefined) ?? todayIso(),
      });
      await b.republish({ roster: [...b.bundle!.roster.filter((r) => r.uid !== p.uid), next] });
      setReason('');
      setEditing(undefined);
      setMsg(`✅ ${target.name}: ${ENROLLMENT_STATUS_ES[patch.status].toLowerCase()}. Clasificación actualizada.`);
    } catch (err) {
      setMsg(`⚠️ ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <section className="card stack-sm">
        <h3>Inscripciones a la temporada</h3>
        <div className="statgrid">
          <div className="stat">
            <strong>{enrollments.length}</strong>
            <span className="small muted">solicitudes</span>
          </div>
          <div className="stat">
            <strong>{count('pendiente')}</strong>
            <span className="small muted">pendientes</span>
          </div>
          <div className="stat">
            <strong>{count('inscrito')}</strong>
            <span className="small muted">confirmados</span>
          </div>
          <div className="stat">
            <strong>{count('retirado')}</strong>
            <span className="small muted">retirados</span>
          </div>
          <div className="stat">
            <strong>{count('rechazada')}</strong>
            <span className="small muted">rechazadas</span>
          </div>
        </div>
        <p className="muted small">
          Los usuarios piden su inscripción desde Liga y aceptan las reglas. Solo los confirmados suman puntos y aparecen en la clasificación. Quien no está inscrito puede usar el resto de la app. Todos los cambios quedan en el historial.
        </p>
      </section>

      <section className="card stack-sm">
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo del cambio (obligatorio para rechazar, retirar o modificar)" aria-label="Motivo del cambio de inscripción" />
        {msg && <p className={msg.startsWith('✅') ? 'small' : 'error small'}>{msg}</p>}
        <div className="filters">
          <select value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filtrar por estado">
            <option value="todos">Todos</option>
            <option value="pendiente">Solicitudes pendientes</option>
            <option value="inscrito">Inscritos</option>
            <option value="retirado">Retirados</option>
            <option value="rechazada">Rechazadas</option>
            <option value="no inscrito">No inscritos</option>
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nombre o correo" aria-label="Buscar jugador" />
        </div>
        {rows.length === 0 && <p className="muted small">No hay usuarios con ese filtro.</p>}
        {rows.map(({ p, e }) => (
          <div key={p.uid} className="enrollrow">
            <div className="row-between">
              <span>
                <strong>{shown(p)}</strong> {staffIds.has(p.uid) && <span className="pill">equipo</span>}
                <br />
                <span className="muted small">{p.email}</span>
              </span>
              <span className={`pill enroll-${e?.status ?? 'ninguna'}`}>{e ? ENROLLMENT_STATUS_ES[e.status] : 'No inscrito'}</span>
            </div>
            {e && (
              <span className="muted small">
                Solicitó el {fmtDay(e.requestedDate ?? dayOf(e.requestedAt))}
                {e.status === 'inscrito' && ` · inscrito desde el ${fmtDay(e.enrolledDate ?? e.requestedDate)}${e.enrolledAt ? ` (aprobado el ${fmtDay(dayOf(e.enrolledAt))})` : ''}`}
                {e.status === 'retirado' && e.withdrawnAt && ` · se retiró el ${fmtDay(dayOf(e.withdrawnAt))}`}
                {e.viaAdmin ? ' · inscrito por el administrador (sin aceptación de reglas registrada)' : e.acceptedRules ? ' · aceptó las reglas' : ''}
              </span>
            )}
            <div className="row-between" style={{ justifyContent: 'flex-start', gap: '.4rem', flexWrap: 'wrap' }}>
              {!e && (
                <button className="btn small" disabled={busy} onClick={() => apply(p, e, { status: 'inscrito' }, false, 'Inscripción directa del administrador.')} aria-label={`Inscribir directamente a ${shown(p)}`}>
                  Inscribir directamente
                </button>
              )}
              {(e?.status === 'pendiente' || e?.status === 'rechazada') && (
                <button className="btn small" disabled={busy} onClick={() => apply(p, e, { status: 'inscrito' }, false, 'Solicitud aprobada.')} aria-label={`Aprobar a ${shown(p)}`}>
                  Aprobar
                </button>
              )}
              {e?.status === 'pendiente' && (
                <button className="btn ghost small" disabled={busy} onClick={() => apply(p, e, { status: 'rechazada' }, true, '')} aria-label={`Rechazar a ${shown(p)}`}>
                  Rechazar
                </button>
              )}
              {e?.status === 'inscrito' && (
                <button className="btn ghost small" disabled={busy} onClick={() => apply(p, e, { status: 'retirado' }, true, '')} aria-label={`Retirar a ${shown(p)}`}>
                  Retirar
                </button>
              )}
              {e?.status === 'retirado' && (
                <button className="btn small" disabled={busy} onClick={() => apply(p, e, { status: 'inscrito' }, true, '')} aria-label={`Reinscribir a ${shown(p)}`}>
                  Reinscribir
                </button>
              )}
              {e && (
                <button
                  className="btn ghost small"
                  onClick={() => {
                    setEditing(editing === p.uid ? undefined : p.uid);
                    setEditStatus(e.status);
                    setEditDate(e.enrolledDate ?? e.requestedDate ?? '');
                  }}
                  aria-label={`Modificar la inscripción de ${shown(p)}`}
                >
                  Modificar
                </button>
              )}
            </div>
            {editing === p.uid && e && (
              <div className="stack-sm rubric">
                <label className="row-between small">
                  Estado
                  <select value={editStatus} onChange={(ev) => setEditStatus(ev.target.value as EnrollmentStatus)} aria-label="Nuevo estado de la inscripción">
                    {(Object.keys(ENROLLMENT_STATUS_ES) as EnrollmentStatus[]).map((s) => (
                      <option key={s} value={s}>
                        {ENROLLMENT_STATUS_ES[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="row-between small">
                  Fecha de inscripción
                  <input type="date" value={editDate} onChange={(ev) => setEditDate(ev.target.value)} aria-label="Fecha de inscripción" />
                </label>
                <p className="muted small">La fecha decide desde cuándo se pueden registrar actividades sin pedir evidencia. Cambiarla queda en el historial.</p>
                <button className="btn small" style={{ alignSelf: 'flex-start' }} disabled={busy} onClick={() => apply(p, e, { status: editStatus, enrolledDate: editDate || undefined }, true, '')}>
                  Guardar cambio
                </button>
              </div>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}

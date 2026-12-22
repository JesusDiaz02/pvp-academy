import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../lib/auth';
import { createPeriod, rebuildStandings, updatePeriod, useExams, usePeriods, useStandings, type Period, type Standing } from '../lib/exams';
import { useCoaches, useProfiles } from '../lib/roles';
import { Loading } from './ui';

/** Tabla de puntos por periodo. El coach ve todo; el alumno ve lo suyo, y la tabla completa si el coach la publicó. */
export default function Standings() {
  const { user, isStaff } = useAuth();
  const { data: periods, error } = usePeriods();
  const [sel, setSel] = useState<string>();
  const period = periods?.find((p) => p.id === sel) ?? periods?.find((p) => p.status === 'abierto') ?? periods?.[0];
  if (!periods) return <Loading error={error} />;

  return (
    <div className="stack">
      {isStaff && <PeriodAdmin periods={periods} period={period} onSelect={setSel} />}
      {!isStaff && periods.length > 1 && (
        <select value={period?.id} onChange={(e) => setSel(e.target.value)} aria-label="Periodo">
          {periods.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.status === 'cerrado' ? ' (cerrado)' : ''}
            </option>
          ))}
        </select>
      )}
      {!period ? (
        <p className="muted">{isStaff ? 'Crea un periodo para empezar a acumular puntos.' : 'Todavía no hay periodos con puntos.'}</p>
      ) : (
        <Table period={period} admin={isStaff} uid={user?.uid} />
      )}
    </div>
  );
}

function PeriodAdmin({ periods, period, onSelect }: { periods: Period[]; period?: Period; onSelect: (id: string) => void }) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const { data: exams } = useExams();
  const { items: profiles } = useProfiles();
  const { items: coaches } = useCoaches();
  const students = useMemo(() => {
    const coachIds = new Set((coaches ?? []).map((c) => c.uid));
    return (profiles ?? []).filter((p) => !coachIds.has(p.uid)).map((p) => ({ uid: p.uid, name: p.nickname || p.name }));
  }, [profiles, coaches]);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card stack-sm">
      <div className="row-between">
        {periods.length > 0 ? (
          <select value={period?.id} onChange={(e) => onSelect(e.target.value)} aria-label="Periodo" style={{ flex: 1 }}>
            {periods.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.status === 'cerrado' ? ' (cerrado)' : ''}
              </option>
            ))}
          </select>
        ) : (
          <strong>Periodos</strong>
        )}
        {!creating && (
          <button className="btn small" onClick={() => setCreating(true)}>
            + Nuevo
          </button>
        )}
      </div>
      {creating && (
        <form
          className="row-between"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const id = await createPeriod(name);
              onSelect(id);
              setName('');
              setCreating(false);
            });
          }}
        >
          <input required placeholder="Nombre (ej. Temporada diciembre)" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
          <button className="btn small" disabled={busy || !name.trim()}>
            Crear
          </button>
          <button type="button" className="btn ghost small" onClick={() => setCreating(false)}>
            Cancelar
          </button>
        </form>
      )}
      {period && (
        <>
          <label className="check small">
            <input type="checkbox" checked={period.publicTable} onChange={(e) => run(() => updatePeriod(period.id, { publicTable: e.target.checked }))} disabled={busy} />
            Tabla visible para los alumnos
          </label>
          <div className="row-between">
            {period.status === 'abierto' ? (
              <button
                className="btn ghost small"
                disabled={busy}
                onClick={() => confirm(`¿Cerrar "${period.name}"? Queda como historial y ya no se le pueden agregar exámenes.`) && run(() => updatePeriod(period.id, { status: 'cerrado', closedAt: Date.now() }))}
              >
                Cerrar periodo
              </button>
            ) : (
              <button className="btn ghost small" disabled={busy} onClick={() => run(() => updatePeriod(period.id, { status: 'abierto', closedAt: undefined }))}>
                Reabrir periodo
              </button>
            )}
            <button className="btn ghost small" disabled={busy || !exams} title="Vuelve a sumar los exámenes cerrados" onClick={() => run(() => rebuildStandings(period.id, exams!, students))}>
              Recalcular puntos
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function Table({ period, admin, uid }: { period: Period; admin: boolean; uid?: string }) {
  const { data: standings, error } = useStandings(period, admin, uid);
  const { data: exams } = useExams();
  const { items: profiles } = useProfiles();
  const { items: coaches } = useCoaches();
  const examById = useMemo(() => new Map((exams ?? []).map((e) => [e.id, e])), [exams]);

  // Para el coach, también aparecen los alumnos que todavía no tienen puntos
  const rows: Standing[] = useMemo(() => {
    const list = [...(standings ?? [])];
    if (admin && profiles) {
      const coachIds = new Set((coaches ?? []).map((c) => c.uid));
      const have = new Set(list.map((s) => s.uid));
      for (const p of profiles) if (!coachIds.has(p.uid) && !have.has(p.uid)) list.push({ uid: p.uid, name: p.nickname || p.name, total: 0, byExam: {}, updatedAt: 0 });
      list.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
    }
    return list;
  }, [standings, admin, profiles, coaches]);

  const [openId, setOpenId] = useState<string>();
  useEffect(() => setOpenId(undefined), [period.id]);
  if (!standings) return <Loading error={error} />;

  const fullTable = admin || period.publicTable;
  const closedInPeriod = (exams ?? []).filter((e) => e.periodId === period.id && e.status === 'cerrado');
  const myRow = rows.find((r) => r.uid === uid);

  if (!fullTable) {
    return (
      <section className="card stack-sm">
        <h3>Mis puntos · {period.name}</h3>
        {myRow ? (
          <>
            <p className="big">{myRow.total} pts</p>
            <ExamPoints row={myRow} examById={examById} />
          </>
        ) : (
          <p className="muted">Todavía no tienes puntos en este periodo. Se suman cuando el coach cierra cada examen.</p>
        )}
      </section>
    );
  }

  return (
    <section className="card stack-sm">
      <div className="row-between">
        <h3>{period.name}</h3>
        <span className="muted small">
          {closedInPeriod.length} {closedInPeriod.length === 1 ? 'examen cerrado' : 'exámenes cerrados'}
        </span>
      </div>
      {admin && !period.publicTable && <p className="muted small">🔒 Solo tú ves esta tabla. Activa "Tabla visible para los alumnos" para publicarla.</p>}
      {rows.length === 0 && <p className="muted small">Todavía no hay puntos.</p>}
      <ol className="standings-list">
        {rows.map((r, i) => (
          <li key={r.uid} className={r.uid === uid ? 'me' : ''}>
            <button type="button" className="standrow" onClick={() => setOpenId(openId === r.uid ? undefined : r.uid)} aria-expanded={openId === r.uid}>
              <span className="pos-n">{i + 1}</span>
              <span className="stand-name">{r.name}</span>
              <strong className="stand-total">{r.total}</strong>
            </button>
            {openId === r.uid && <ExamPoints row={r} examById={examById} />}
          </li>
        ))}
      </ol>
      <p className="muted small">Los puntos se suman cuando el coach cierra cada examen.</p>
    </section>
  );
}

function ExamPoints({ row, examById }: { row: Standing; examById: Map<string, { title: string; maxPoints: number }> }) {
  const entries = Object.entries(row.byExam);
  if (entries.length === 0) return <p className="muted small">Sin exámenes cerrados todavía.</p>;
  return (
    <ul className="changes small">
      {entries.map(([eid, pts]) => (
        <li key={eid}>
          {examById.get(eid)?.title ?? 'Examen'}: <strong>{pts}</strong>
          {examById.get(eid) ? ` / ${examById.get(eid)!.maxPoints}` : ''}
        </li>
      ))}
    </ul>
  );
}

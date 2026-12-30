import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { daysLeft, drawWinners, isComplete, monthCount, monthKey, monthLabel, missionProgress, parseCodes, qualifiesForPrize, reserveCount, secureRandom, shortDay, ticketsOfYear, toCsv, type PassportConfig } from '../../lib/passport';
import { addPrize, importCodes, saveConfig, saveDraw, saveMission, setPrizeLeft, useAllDeliveries, useAllStamps, useCodes, useDraws, useMembers, useMissions, usePassportConfig, usePassportEvents, usePrizes, type CodeDoc, type PrizeDoc } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';
import { download } from './download';

type Tab = 'codigos' | 'premios' | 'tickets' | 'stickers';
export default function AdminInventory() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>('codigos');
  if (!isAdmin) return <p className="muted">Solo para administradores.</p>;
  return (
    <div className="stack">
      <div className="rowline"><h1 style={{ margin: 0 }}>Inventario</h1><span className="pill gold">Admin</span></div>
      <div className="chips" role="tablist">
        {([['codigos', 'Códigos'], ['premios', 'Premios'], ['tickets', 'Tickets'], ['stickers', 'Stickers']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'codigos' && <Codes />}
      {tab === 'premios' && <Prizes kind="premio" />}
      {tab === 'stickers' && <Prizes kind="sticker" />}
      {tab === 'tickets' && <Tickets />}
    </div>
  );
}

// ---------------------------------------------------------------- códigos
function Codes() {
  const { data: codes } = useCodes(true);
  const { data: members } = useMembers(true);
  const { data: stamps } = useAllStamps(true);
  const { data: events } = usePassportEvents();
  const { data: deliveries } = useAllDeliveries(true);
  const cfg = usePassportConfig();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<{ n: string; r: string; p: string; m: string }>();
  const parsed = useMemo(() => parseCodes(text), [text]);
  const today = todayIso();
  const list = (codes ?? []) as CodeDoc[];
  const avail = list.filter((c) => c.status === 'disponible' && (c.expires === null || c.expires >= today));
  const soon = avail.filter((c) => { const d = daysLeft(c.expires, today); return d !== null && d <= 7; });
  const expired = list.filter((c) => c.status === 'disponible' && c.expires !== null && c.expires < today);
  const groups = useMemo(() => {
    const g = new Map<string, { origin: string; expires: string | null; n: number }>();
    for (const c of avail) {
      const k = `${c.origin}|${c.expires ?? ''}`;
      const x = g.get(k) ?? { origin: c.origin || 'Sin origen', expires: c.expires, n: 0 };
      x.n++;
      g.set(k, x);
    }
    return [...g.values()].sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999'));
  }, [avail]);
  const d = draft ?? { n: String(cfg.codeEveryN), r: String(cfg.reservePct), p: String(cfg.passportAt), m: cfg.milestones.join(', ') };
  const saveCfg = async () => {
    const next: PassportConfig = {
      codeEveryN: Math.max(1, Math.round(Number(d.n)) || 5),
      reservePct: Math.min(90, Math.max(0, Math.round(Number(d.r)) || 0)),
      passportAt: Math.max(1, Math.round(Number(d.p)) || 10),
      milestones: [...new Set(d.m.split(/[ ,;]+/).map(Number).filter((x) => x > 0))].sort((a, b) => a - b),
    };
    await saveConfig(next);
    setDraft(undefined);
    setMsg('Reglas guardadas.');
  };
  const exportAttendance = () => {
    const ev = new Map((events ?? []).map((e) => [e.id, e]));
    download('asistencia.csv', toCsv([['Evento', 'Fecha', 'Entrenador', 'Foto', 'Campfire', 'Completa', 'Registró'], ...(stamps ?? []).map((s) => [ev.get(s.eventId)?.title ?? s.eventId, ev.get(s.eventId)?.date ?? '', s.name, s.photo === false ? 'no' : 'sí', s.campfire === false ? 'no' : 'sí', isComplete(s) ? 'sí' : 'no', s.byName ?? ''])]));
  };
  const exportTrainers = () => {
    const by = new Map<string, number>();
    for (const s of stamps ?? []) if (isComplete(s)) by.set(s.uid, (by.get(s.uid) ?? 0) + 1);
    download('quedadas-por-entrenador.csv', toCsv([['Entrenador', 'Quedadas', 'Pasaporte N.º'], ...(members ?? []).filter((m) => m.status === 'activo').map((m) => [m.name, by.get(m.uid) ?? 0, m.passportNumber ?? '']).sort((a, b) => Number(b[1]) - Number(a[1]))]));
  };
  return (
    <>
      {msg && <p className="small" role="status" data-testid="inv-msg">{msg}</p>}
      <section className="card stack-sm" data-testid="code-stats">
        <div className="rowline"><div><span className="muted small">Disponibles</span><br /><strong className="title" style={{ fontSize: '1.8rem' }}>{avail.length}</strong></div><div style={{ textAlign: 'right' }}><span className="muted small">Reservados para sorteos</span><br /><strong className="title" style={{ fontSize: '1.8rem', color: 'var(--gold)' }}>{reserveCount(list, cfg, today)}</strong></div></div>
        <span className="muted small">Entregados: {list.filter((c) => c.status === 'entregado').length}</span>
        {soon.length > 0 && <p className="warnbox small">⏰ {soon.length} {soon.length === 1 ? 'código vence' : 'códigos vencen'} en 7 días o menos.</p>}
        {expired.length > 0 && <p className="warnbox small">{expired.length} sin entregar ya venció.</p>}
      </section>
      <strong className="title">Orden de entrega: vence primero</strong>
      {groups.map((g, i) => (
        <div key={g.origin + g.expires} className="card rowline" data-testid="code-group">
          <span>{g.origin}<br /><span className="muted small">{g.expires ? `Vence ${fmtDay(g.expires)}` : 'Sin vencimiento'} · {g.n} códigos</span></span>
          <span className={i === 0 ? 'pill gold' : 'pill'}>{i === 0 ? 'Entregar primero' : 'Siguiente'}</span>
        </div>
      ))}
      {!groups.length && <p className="card muted small">No hay códigos disponibles. Importa algunos abajo.</p>}
      <section className="card stack-sm">
        <strong className="title">Importar códigos (CSV)</strong>
        <span className="muted small">Una línea por código: <span className="mono">código, origen, vencimiento, tipo</span> (único o 24h). Vence como AAAA-MM-DD o DD/MM/AAAA.</span>
        <textarea aria-label="Códigos a importar" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={'ABCD1234, Wild Area, 2027-02-01, único'} />
        {text && <span className="small">{parsed.rows.length} válidos{parsed.errors.length ? ` · ${parsed.errors.length} con problemas` : ''}</span>}
        {parsed.errors.slice(0, 5).map((e) => <span key={e} className="error small">{e}</span>)}
        <button className="btn" disabled={!parsed.rows.length} onClick={async () => {
          const r = await importCodes(parsed.rows);
          setText('');
          setMsg(`Importados: ${r.added}${r.skipped ? ` · ya existían: ${r.skipped}` : ''}.`);
        }}>Importar {parsed.rows.length || ''}</button>
      </section>
      <section className="card stack-sm">
        <strong className="title">Reglas (configurables)</strong>
        <label className="field small">1 código cada N quedadas<input inputMode="numeric" value={d.n} onChange={(e) => setDraft({ ...d, n: e.target.value })} /></label>
        <label className="field small">Reserva para sorteos (%)<input inputMode="numeric" value={d.r} onChange={(e) => setDraft({ ...d, r: e.target.value })} /></label>
        <label className="field small">Quedadas para el pasaporte físico<input inputMode="numeric" value={d.p} onChange={(e) => setDraft({ ...d, p: e.target.value })} /></label>
        <label className="field small">Hitos (separados por coma)<input value={d.m} onChange={(e) => setDraft({ ...d, m: e.target.value })} /></label>
        <button className="btn" onClick={saveCfg}>Guardar reglas</button>
      </section>
      <section className="card stack-sm">
        <strong className="title">Reportes (CSV)</strong>
        <div className="rowline">
          <button className="btn ghost small" onClick={exportAttendance}>Asistencia</button>
          <button className="btn ghost small" onClick={exportTrainers}>Quedadas por entrenador</button>
          <button className="btn ghost small" onClick={() => download('entregas.csv', toCsv([['Entrenador', 'Qué', 'Código', 'Fecha', 'Entregó'], ...(deliveries ?? []).map((x) => [x.name, x.label, x.code ?? '', new Date(x.at).toISOString().slice(0, 10), x.byName])]))}>Entregas</button>
        </div>
      </section>
    </>
  );
}

// ---------------------------------------------------------------- premios donados y sorteo (también stickers)
function Prizes({ kind }: { kind: 'premio' | 'sticker' }) {
  const { user } = useAuth();
  const { data: prizes } = usePrizes(true);
  const { data: members } = useMembers(true);
  const { data: stamps } = useAllStamps(true);
  const { data: events } = usePassportEvents();
  const { data: missions } = useMissions();
  const { data: draws } = useDraws(true);
  const [name, setName] = useState('');
  const [donor, setDonor] = useState('');
  const [qty, setQty] = useState('1');
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const [prizeId, setPrizeId] = useState('');
  const [units, setUnits] = useState('1');
  const [result, setResult] = useState<string>();
  const list = (prizes ?? []).filter((p) => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name));
  const avail = list.filter((p) => p.left > 0);
  const prize = (prizes ?? []).find((p) => p.id === (prizeId || avail[0]?.id)) as PrizeDoc | undefined;
  const goal = (missions ?? []).find((m) => m.month === month)?.goal ?? 3;
  const qualified = useMemo(() => {
    const active = (members ?? []).filter((m) => m.status === 'activo');
    const evs = events ?? [];
    return active.map((m) => {
      const done = new Set((stamps ?? []).filter((s) => s.uid === m.uid && isComplete(s)).map((s) => s.eventId));
      return { uid: m.uid, name: m.name, tickets: ticketsOfYear(evs, done, month.slice(0, 4)), inMonth: monthCount(evs, done, month) };
    }).filter((p) => qualifiesForPrize(p.inMonth, goal));
  }, [members, stamps, events, month, goal]);

  return (
    <>
      <section className="card stack-sm">
        <strong className="title">{kind === 'premio' ? 'Premios donados' : 'Stickers'}</strong>
        {!list.length && <span className="muted small">Todavía no hay registros.</span>}
        {list.map((p) => (
          <div key={p.id} className="rowline" data-testid="prize-row">
            <span>{p.name}{p.donor ? ` · ${p.donor}` : ''}<br /><span className="muted small">quedan {p.left} de {p.qty}</span></span>
            <span className="rowline"><button className="btn ghost small" aria-label={`Quitar uno de ${p.name}`} onClick={() => setPrizeLeft(p.id, p.left - 1)}>−</button><button className="btn ghost small" aria-label={`Sumar uno a ${p.name}`} onClick={() => setPrizeLeft(p.id, p.left + 1)}>+</button></span>
          </div>
        ))}
        <input aria-label="Nombre del premio" placeholder={kind === 'premio' ? 'Premio (ej. Póster)' : 'Sticker (ej. Pack GoBaqSquad)'} value={name} onChange={(e) => setName(e.target.value)} />
        {kind === 'premio' && <input aria-label="Donante" placeholder="Donante (opcional)" value={donor} onChange={(e) => setDonor(e.target.value)} />}
        <input aria-label="Cantidad" inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, ''))} />
        <button className="btn" disabled={!name.trim() || !Number(qty)} onClick={async () => { await addPrize({ name, donor, qty: Number(qty), kind }); setName(''); setDonor(''); setQty('1'); }}>Agregar al inventario</button>
      </section>

      {kind === 'premio' && (
        <section className="card stack-sm" data-testid="draw">
          <strong className="title">Sorteo del premio del mes</strong>
          <span className="muted small">Participan quienes cumplieron la meta del mes. Si hay tantos premios como calificados, ganan todos; si no, se sortea con un boleto por cada sello del año.</span>
          <label className="field small">Mes<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <label className="field small">Premio
            <select value={prize?.id ?? ''} onChange={(e) => setPrizeId(e.target.value)}>
              {!avail.length && <option value="">No hay premios con existencias</option>}
              {avail.map((p) => <option key={p.id} value={p.id}>{p.name} (quedan {p.left})</option>)}
            </select>
          </label>
          <label className="field small">Unidades a sortear<input inputMode="numeric" value={units} onChange={(e) => setUnits(e.target.value.replace(/\D/g, ''))} /></label>
          <span className="small" data-testid="qualified">{qualified.length} calificados con meta de {goal} quedadas en {monthLabel(month)}.</span>
          {result && <p className="small" role="status" data-testid="draw-result">{result}</p>}
          <button className="btn" disabled={!prize || !Number(units) || !qualified.length || Number(units) > prize.left} onClick={async () => {
            if (!prize || !user) return;
            const n = Number(units);
            const winners = drawWinners(qualified, n, secureRandom);
            await saveDraw({ at: Date.now(), month, prizeId: prize.id, prizeName: prize.name, units: n, rule: n >= qualified.length ? 'todos' : 'boletos', participants: qualified.map(({ uid, name, tickets }) => ({ uid, name, tickets })), winners: winners.map(({ uid, name }) => ({ uid, name })), by: user.uid, byName: user.name }, prize.left);
            setResult(`🎉 ${n >= qualified.length ? 'Alcanzan para todos' : 'Ganadores'}: ${winners.map((w) => w.name).join(', ')}. Quedaron por entregar en Pendientes.`);
          }}>Realizar sorteo</button>
          {!!draws?.length && (
            <details className="small"><summary>Sorteos anteriores ({draws.length})</summary>
              {draws.map((d) => <p key={d.id} className="small">{fmtDay(new Date(d.at).toISOString().slice(0, 10))} · {d.prizeName}: {d.winners.map((w) => w.name).join(', ')} <span className="muted">({d.participants.length} participantes)</span></p>)}
            </details>
          )}
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- misión del mes y Ticket del Mes
function Tickets() {
  const { data: events } = usePassportEvents();
  const { data: missions } = useMissions();
  const { data: members } = useMembers(true);
  const { data: stamps } = useAllStamps(true);
  const [month, setMonth] = useState(todayIso().slice(0, 7));
  const saved = (missions ?? []).find((m) => m.month === month);
  const [sel, setSel] = useState<Record<string, string[]>>({});
  const [goal, setGoal] = useState<Record<string, string>>({});
  const [prize, setPrize] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  const monthEvents = (events ?? []).filter((e) => monthKey(e.date) === month).sort((a, b) => a.date.localeCompare(b.date));
  const ids = sel[month] ?? saved?.eventIds ?? monthEvents.filter((e) => (e.kind ?? 'sabado') !== 'torneo').map((e) => e.id);
  const g = goal[month] ?? String(saved?.goal ?? 3);
  const p = prize[month] ?? saved?.prize ?? '';
  const active = (members ?? []).filter((m) => m.status === 'activo');
  const completed = saved ? active.filter((m) => missionProgress(saved, new Set((stamps ?? []).filter((s) => s.uid === m.uid && isComplete(s)).map((s) => s.eventId))).complete) : [];
  return (
    <>
      {msg && <p className="small" role="status" data-testid="mission-msg">{msg}</p>}
      <section className="card stack-sm" data-testid="mission-editor">
        <strong className="title">Misión del mes</strong>
        <span className="muted small">Marca los eventos válidos. Quien asista a todos recibe el Ticket del Mes. Los meses sin eventos no rompen nada.</span>
        <label className="field small">Mes<input type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></label>
        {!monthEvents.length && <span className="muted small">No hay encuentros creados en {monthLabel(month)}. Créalos en Escanear.</span>}
        {monthEvents.map((e) => (
          <label key={e.id} className={`toggle${ids.includes(e.id) ? ' on' : ''}`}>{shortDay(e.date)} · {e.title}
            <input type="checkbox" checked={ids.includes(e.id)} onChange={(ev) => setSel({ ...sel, [month]: ev.target.checked ? [...ids, e.id] : ids.filter((x) => x !== e.id) })} />
          </label>
        ))}
        <label className="field small">Meta del mes para el premio (quedadas)<input inputMode="numeric" value={g} onChange={(e) => setGoal({ ...goal, [month]: e.target.value.replace(/\D/g, '') })} /></label>
        <label className="field small">Premio del mes (se anuncia el día 1)<input value={p} placeholder="Ej. Póster exclusivo" onChange={(e) => setPrize({ ...prize, [month]: e.target.value })} /></label>
        <button className="btn" disabled={!ids.length} onClick={async () => { await saveMission({ month, eventIds: ids, goal: Math.max(1, Number(g) || 3), prize: p.trim() || undefined }); setMsg(`Misión de ${monthLabel(month)} publicada.`); }}>Publicar misión</button>
      </section>
      {saved && (
        <section className="card stack-sm" data-testid="mission-done">
          <strong className="title">Ticket del Mes · {monthLabel(month)}</strong>
          <span className="small">{completed.length} {completed.length === 1 ? 'entrenador completó' : 'entrenadores completaron'} la misión{completed.length ? `: ${completed.map((c) => c.name).join(', ')}` : ''}.</span>
          <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} disabled={!completed.length} onClick={() => download(`ticket-${month}.csv`, toCsv([['Entrenador', 'Pasaporte N.º'], ...completed.map((c) => [c.name, c.passportNumber ?? ''])]))}>Lista para imprimir (CSV)</button>
          <span className="muted small">La entrega se marca en Pendientes → Tickets.</span>
        </section>
      )}
    </>
  );
}

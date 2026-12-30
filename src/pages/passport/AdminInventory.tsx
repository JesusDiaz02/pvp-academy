import { useMemo, useState } from 'react';
import { useAuth } from '../../lib/auth';
import { daysLeft, isComplete, parseCodes, reserveCount, toCsv, type PassportConfig } from '../../lib/passport';
import { importCodes, saveConfig, useAllDeliveries, useAllStamps, useCodes, useMembers, usePassportConfig, usePassportEvents, type CodeDoc } from '../../lib/passportData';
import { fmtDay, todayIso } from '../../lib/seasonBundle';
import { download } from './AdminPending';

export default function AdminInventory() {
  const { isAdmin } = useAuth();
  const { data: codes } = useCodes(isAdmin);
  const { data: members } = useMembers(isAdmin);
  const { data: stamps } = useAllStamps(isAdmin);
  const { data: events } = usePassportEvents();
  const { data: deliveries } = useAllDeliveries(isAdmin);
  const cfg = usePassportConfig();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<{ n: string; r: string; p: string; m: string }>();
  const parsed = useMemo(() => parseCodes(text), [text]);
  const today = todayIso();
  const list = (codes ?? []) as CodeDoc[];
  const avail = list.filter((c) => c.status === 'disponible');
  const soon = avail.filter((c) => { const d = daysLeft(c.expires, today); return d !== null && d >= 0 && d <= 7; });
  const expired = avail.filter((c) => { const d = daysLeft(c.expires, today); return d !== null && d < 0; });
  if (!isAdmin) return <p className="muted">Solo para administradores.</p>;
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
    <div className="stack">
      <h1 style={{ margin: 0 }}>Inventario</h1>
      {msg && <p className="small" role="status" data-testid="inv-msg">{msg}</p>}
      <section className="card stack-sm" data-testid="code-stats">
        <strong className="title">Códigos del programa</strong>
        <div className="rowline small"><span>Disponibles <strong>{avail.length}</strong></span><span>Entregados <strong>{list.length - avail.length}</strong></span><span>Reserva <strong>{reserveCount(list, cfg, today)}</strong></span></div>
        {soon.length > 0 && <p className="warnbox small">⏰ {soon.length} {soon.length === 1 ? 'código vence' : 'códigos vencen'} en 7 días o menos (el primero: {fmtDay(soon.map((c) => c.expires!).sort()[0])}).</p>}
        {expired.length > 0 && <p className="warnbox small">{expired.length} sin entregar ya venció.</p>}
      </section>

      <section className="card stack-sm">
        <strong className="title">Importar códigos</strong>
        <span className="muted small">Pega una línea por código: <span className="mono">código, origen, vencimiento, tipo</span> (tipo: único o 24h). Vence como AAAA-MM-DD o DD/MM/AAAA.</span>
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
    </div>
  );
}

import { useState } from 'react';
import { deleteMatch, reportResult, type Match, type Tournament } from '../lib/tournaments';

/** Un combate: quién juega, el resultado y, para los jugadores o el coach, cómo reportarlo o corregirlo. */
export default function MatchRow({ t, m, uid, isAdmin }: { t: Tournament; m: Match; uid?: string; isAdmin: boolean }) {
  const [score, setScore] = useState(m.score || '2-0');
  const [busy, setBusy] = useState(false);
  const canReport = isAdmin || (t.status === 'en_curso' && !!uid && (uid === m.a || uid === m.b));
  const send = async (winner: string | null) => {
    if (!uid) return;
    setBusy(true);
    try {
      await reportResult(t.id, m.id, uid, winner, score);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  if (m.bye) {
    return (
      <div className="match">
        <div className="match-main">
          <span className="side won">🏆 {m.aName}</span>
          <span className="vs">pase</span>
          <span className="side lost">—</span>
        </div>
        <span className="muted small">Pase automático: cuenta como victoria, pero no en los desempates.</span>
        {isAdmin && (
          <button
            className="btn ghost small"
            style={{ alignSelf: 'flex-start' }}
            aria-label="Borrar pase"
            onClick={async () => {
              if (confirm(`¿Borrar el pase de ${m.aName}?`)) await deleteMatch(t.id, m.id);
            }}
          >
            ✕
          </button>
        )}
      </div>
    );
  }
  const side = (id: string, name: string) => (
    <span className={`side ${m.winner === id ? 'won' : m.winner ? 'lost' : ''}`}>
      {m.winner === id && '🏆 '}
      {name}
    </span>
  );
  return (
    <div className="match">
      <div className="match-main">
        {side(m.a, m.aName)}
        {/* El marcador se guarda desde el ganador ("2-1"); se muestra en el orden A-B */}
        <span className="vs">{m.winner && m.score ? (m.winner === m.a ? m.score : m.score.split('-').reverse().join('-')) : 'vs'}</span>
        {side(m.b, m.bName)}
      </div>
      {canReport && (
        <div className="match-actions">
          {!m.winner ? (
            <>
              <select value={score} onChange={(e) => setScore(e.target.value)} aria-label="Marcador">
                <optgroup label="Al mejor de 3">
                  <option value="2-0">2-0</option>
                  <option value="2-1">2-1</option>
                </optgroup>
                <optgroup label="Al mejor de 5 (finales)">
                  <option value="3-0">3-0</option>
                  <option value="3-1">3-1</option>
                  <option value="3-2">3-2</option>
                </optgroup>
                <option value="">sin marcador</option>
              </select>
              <button className="btn small" disabled={busy} onClick={() => send(m.a)}>
                Ganó {m.aName.split(' ')[0]}
              </button>
              <button className="btn small" disabled={busy} onClick={() => send(m.b)}>
                Ganó {m.bName.split(' ')[0]}
              </button>
            </>
          ) : isAdmin ? (
            <button className="btn ghost small" disabled={busy} onClick={() => send(null)}>
              Corregir resultado
            </button>
          ) : (
            <span className="muted small">Resultado registrado. Si hay un error, avísale al coach.</span>
          )}
          {isAdmin && (
            <button
              className="btn ghost small"
              aria-label="Borrar combate"
              onClick={async () => {
                if (confirm(`¿Borrar el combate ${m.aName} vs ${m.bName}?`)) await deleteMatch(t.id, m.id);
              }}
            >
              ✕
            </button>
          )}
        </div>
      )}
    </div>
  );
}

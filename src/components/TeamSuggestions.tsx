import { useMemo, useState } from 'react';
import type { Db } from '../lib/data';
import { suggestTeammates } from '../lib/suggest';
import type { RankingEntry, TeamMember } from '../lib/types';
import { MoveName, Sprite, TypeBadge } from './ui';

/** Ideas de Pokémon para completar el equipo según tipos, cobertura, amenazas y roles. */
export default function TeamSuggestions({ db, rankings, members, onAdd }: { db: Db; rankings: RankingEntry[] | undefined; members: TeamMember[]; onAdd: (speciesId: string) => void }) {
  const [legalOnly, setLegalOnly] = useState(true);
  const [limit, setLimit] = useState(6);
  const list = useMemo(() => (rankings ? suggestTeammates(db, rankings, members, { legalOnly, limit }) : []), [db, rankings, members, legalOnly, limit]);

  return (
    <section className="card stack-sm">
      <div className="row-between">
        <h3>💡 {members.length === 0 ? 'Para empezar' : 'Sugerencias para tu equipo'}</h3>
        <label className="check small">
          <input type="checkbox" checked={legalOnly} onChange={(e) => setLegalOnly(e.target.checked)} />
          Solo legales para torneo
        </label>
      </div>
      <p className="muted small">
        {members.length === 0
          ? 'Los mejor rankeados de esta liga. Cuando agregues uno, las sugerencias se ajustan a tu equipo.'
          : 'Según los tipos de tu equipo, lo que no cubre y a quién le pierde. Son ideas, tú decides.'}
      </p>
      {!rankings ? (
        <p className="muted small">Cargando…</p>
      ) : list.length === 0 ? (
        <p className="muted small">No encontré sugerencias para esta combinación{legalOnly ? '; prueba quitando "solo legales para torneo"' : ''}.</p>
      ) : (
        list.map((s) => {
          const p = db.byId.get(s.speciesId);
          if (!p) return null;
          const [fast, c1, c2] = s.moveset;
          const elite = new Set(p.eliteMoves ?? []);
          return (
            <div key={s.speciesId} className="sugg">
              <div className="row-between">
                <div className="member-head">
                  <Sprite p={p} size={44} />
                  <div>
                    <strong>{p.speciesName}</strong>
                    <div>
                      {p.types.map((t) => (
                        <TypeBadge key={t} type={t} />
                      ))}
                    </div>
                  </div>
                </div>
                <button className="btn small" onClick={() => onAdd(s.speciesId)}>
                  + Agregar
                </button>
              </div>
              <div className="small">
                {[fast, c1, c2].filter(Boolean).map((id, i) => (
                  <span key={id}>
                    {i > 0 && ' · '}
                    <MoveName m={db.moveById.get(id!)} elite={elite.has(id!)} />
                  </span>
                ))}
              </div>
              <ul className="reasons">
                {s.reasons.map((r) => (
                  <li key={r.text} className={`reason ${r.kind}`}>
                    {r.kind === 'good' ? '✓' : r.kind === 'warn' ? '⚠' : '·'} {r.text}
                  </li>
                ))}
              </ul>
            </div>
          );
        })
      )}
      {rankings && list.length >= limit && limit < 18 && (
        <button className="btn ghost small" onClick={() => setLimit(limit + 6)}>
          Ver más sugerencias
        </button>
      )}
    </section>
  );
}

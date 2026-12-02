import { MOVE_LANGS, usePrefs, type MoveLang } from '../lib/prefs';

/** Selector del idioma de los nombres de ataques. */
export default function MoveLangSelect({ compact = false }: { compact?: boolean }) {
  const { moveLang, setMoveLang } = usePrefs();
  const select = (
    <select value={moveLang} onChange={(e) => setMoveLang(e.target.value as MoveLang)} aria-label="Idioma de los ataques" className={compact ? 'compact' : ''}>
      {MOVE_LANGS.map((l) => (
        <option key={l.id} value={l.id}>
          {compact ? `Ataques: ${l.label}` : l.label}
        </option>
      ))}
    </select>
  );
  if (compact) return select;
  return (
    <label className="field">
      <span className="small">Idioma de los ataques</span>
      {select}
      <span className="muted small">Como los ves en tu Pokémon GO. Si tocas un ataque traducido, ves su nombre en inglés (el de PvPoke).</span>
    </label>
  );
}

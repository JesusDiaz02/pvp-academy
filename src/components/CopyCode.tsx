import { useState } from 'react';
import { formatCode } from '../lib/roles';

/** Código de entrenador con botón para copiarlo (para pegarlo en "Agregar amigo"). */
export default function CopyCode({ code, plain }: { code?: string; plain?: boolean }) {
  const [ok, setOk] = useState(false);
  if (!code) return <span className="muted small">sin código</span>;
  return (
    <span className="copycode">
      <span className="code small">{plain ? code : formatCode(code)}</span>
      <button
        type="button"
        className="btn ghost small"
        title="Copiar código"
        onClick={async (e) => {
          e.preventDefault();
          e.stopPropagation();
          await navigator.clipboard?.writeText(code).catch(() => {});
          setOk(true);
          setTimeout(() => setOk(false), 1500);
        }}
      >
        {ok ? '✓' : '📋'}
      </button>
    </span>
  );
}

import { useRegisterSW } from 'virtual:pwa-register/react';

/** Aviso discreto cuando hay una versión nueva: no recarga la página sola. */
export default function UpdateBanner() {
  const {
    needRefresh: [need, setNeed],
    updateServiceWorker,
  } = useRegisterSW();
  if (!need) return null;
  return (
    <div className="updatebar" role="status">
      <span>Hay una versión nueva de la app.</span>
      <button className="btn small" onClick={() => updateServiceWorker(true)}>Actualizar</button>
      <button className="btn ghost small" onClick={() => setNeed(false)} aria-label="Ahora no">✕</button>
    </div>
  );
}

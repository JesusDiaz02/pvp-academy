import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';

/** Lector de QR con la cámara trasera. Llama a onScan con el texto leído (no repite el mismo código en 3 s). */
export default function QrScanner({ onScan }: { onScan: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const cb = useRef(onScan);
  useEffect(() => {
    cb.current = onScan;
  });
  useEffect(() => {
    let stream: MediaStream | undefined;
    let raf = 0;
    let live = true;
    let last = '';
    let lastAt = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const tick = () => {
      const v = video.current;
      if (live && v && ctx && v.readyState >= 2 && v.videoWidth) {
        const w = Math.min(640, v.videoWidth);
        canvas.width = w;
        canvas.height = Math.round((v.videoHeight / v.videoWidth) * w);
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
        if (r?.data && (r.data !== last || Date.now() - lastAt > 3000)) {
          last = r.data;
          lastAt = Date.now();
          cb.current(r.data);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((s) => {
        if (!live) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => {});
        }
        tick();
      })
      .catch(() => setErr('No se pudo abrir la cámara. Revisa el permiso del navegador o busca al entrenador por nick.'));
    if (!navigator.mediaDevices) setErr('Este navegador no permite usar la cámara. Busca al entrenador por nick.');
    return () => {
      live = false;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  if (err) return <p className="warnbox small">{err}</p>;
  return (
    <div className="scanbox">
      <video ref={video} playsInline muted aria-label="Cámara para leer el QR" />
      <div className="frame" />
    </div>
  );
}

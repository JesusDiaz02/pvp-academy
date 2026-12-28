import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Código QR como imagen (se genera en el navegador, sin servicios externos). */
export default function QrImg({ text, size = 200, label }: { text: string; size?: number; label: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(text, { width: size * 2, margin: 1 }).then((u) => live && setSrc(u), () => {});
    return () => {
      live = false;
    };
  }, [text, size]);
  return src ? <img src={src} width={size} height={size} alt={label} style={{ background: '#fff', borderRadius: 8 }} /> : <div style={{ width: size, height: size }} />;
}

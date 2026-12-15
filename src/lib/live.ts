import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentReference, type Query } from 'firebase/firestore';
import { db } from './firebase';

/**
 * Lectura en vivo de un documento o de una consulta de Firestore.
 * `make` devuelve la referencia (o null si todavía no se puede leer). Para un documento,
 * `data` trae [el documento] o [] si no existe. `error` trae el mensaje si las reglas lo niegan.
 */
export function useSnap<T>(make: () => Query | DocumentReference | null, deps: unknown[], map: (id: string, d: Record<string, unknown>) => T) {
  const [data, setData] = useState<T[] | null>(null);
  const [error, setError] = useState<string>();
  useEffect(() => {
    const target = db ? make() : null;
    if (!target) return;
    setData(null);
    setError(undefined);
    const onErr = (e: Error) => setError(e.message);
    if (target.type === 'document') {
      return onSnapshot(target as DocumentReference, (d) => setData(d.exists() ? [map(d.id, d.data())] : []), onErr);
    }
    return onSnapshot(target as Query, (s) => setData(s.docs.map((d) => map(d.id, d.data()))), onErr);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, error };
}

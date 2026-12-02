import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { useAuth } from './auth';
import { db as fdb } from './firebase';
import type { Move } from './types';

/**
 * Idioma de los nombres de ataques. PvPoke los trae en inglés; los nombres en
 * español salen de los textos oficiales del juego (ver scripts/move-names.mjs).
 */
export type MoveLang = 'la' | 'es' | 'en';
export const MOVE_LANGS: { id: MoveLang; label: string }[] = [
  { id: 'la', label: 'Español (Latinoamérica)' },
  { id: 'es', label: 'Español (España)' },
  { id: 'en', label: 'English (como PvPoke)' },
];
const LS_KEY = 'pvp-academy.move-lang';
const DEFAULT: MoveLang = 'la';
const isLang = (v: unknown): v is MoveLang => v === 'la' || v === 'es' || v === 'en';

type Ctx = { moveLang: MoveLang; setMoveLang: (l: MoveLang) => void };
const PrefsCtx = createContext<Ctx | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user, profile } = useAuth();
  const [local, setLocal] = useState<MoveLang>(() => {
    const v = localStorage.getItem(LS_KEY);
    return isLang(v) ? v : DEFAULT;
  });
  // Con sesión iniciada manda lo guardado en el perfil (así sigue al usuario entre dispositivos)
  const fromProfile = (profile as { moveLang?: unknown } | null)?.moveLang;
  const moveLang = isLang(fromProfile) ? fromProfile : local;

  const setMoveLang = useCallback(
    (l: MoveLang) => {
      localStorage.setItem(LS_KEY, l);
      setLocal(l);
      if (fdb && user && user.uid !== 'local') setDoc(doc(fdb, 'users', user.uid), { moveLang: l }, { merge: true }).catch(() => {});
    },
    [user],
  );
  return <PrefsCtx.Provider value={{ moveLang, setMoveLang }}>{children}</PrefsCtx.Provider>;
}

export function usePrefs() {
  const c = useContext(PrefsCtx);
  if (!c) throw new Error('usePrefs fuera de PrefsProvider');
  return c;
}

/** Nombre de un ataque en el idioma elegido (si no hay traducción, en inglés). */
export const moveLabel = (m: Pick<Move, 'name' | 'i18n'>, lang: MoveLang) => (lang === 'en' ? m.name : (m.i18n?.[lang] ?? m.name));

/** Atajo para componentes: devuelve una función ataque → nombre en el idioma del usuario. */
export function useMoveLabel() {
  const { moveLang } = usePrefs();
  return (m: Pick<Move, 'name' | 'i18n'> | undefined, fallback = '—') => (m ? moveLabel(m, moveLang) : fallback);
}

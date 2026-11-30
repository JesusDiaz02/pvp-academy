import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import { auth, db, firebaseEnabled } from './firebase';
import { OWNER_UID, saveProfile } from './roles';

export type AppUser = { uid: string; name: string; email?: string; photo?: string };

type AuthCtx = {
  user: AppUser | null;
  loading: boolean;
  /** Coach del grupo: existe el documento admins/{uid} en Firestore. */
  isAdmin: boolean;
  /** Coach principal: el único que nombra o quita coaches. */
  isOwner: boolean;
  loginGoogle: () => Promise<void>;
  loginEmail: (email: string, pass: string) => Promise<void>;
  registerEmail: (name: string, email: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);
const LOCAL_USER: AppUser = { uid: 'local', name: 'Entrenador local' };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(firebaseEnabled ? null : LOCAL_USER);
  const [loading, setLoading] = useState(firebaseEnabled);
  const [isAdmin, setIsAdmin] = useState(!firebaseEnabled);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      const appUser = u ? { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Entrenador', email: u.email ?? undefined, photo: u.photoURL ?? undefined } : null;
      setUser(appUser);
      if (appUser) saveProfile(appUser).catch(() => {});
      if (!appUser) {
        setIsAdmin(false);
        setLoading(false);
      }
    });
  }, []);

  // Rol de coach en vivo: si el coach principal te lo da o te lo quita, cambia al instante.
  useEffect(() => {
    if (!db || !user) return;
    return onSnapshot(
      doc(db, 'admins', user.uid),
      (d) => {
        setIsAdmin(d.exists());
        setLoading(false);
      },
      () => {
        setIsAdmin(false);
        setLoading(false);
      },
    );
  }, [user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const value: AuthCtx = {
    user,
    loading,
    isAdmin,
    isOwner: firebaseEnabled ? user?.uid === OWNER_UID : true,
    loginGoogle: async () => {
      if (auth) await signInWithPopup(auth, new GoogleAuthProvider());
    },
    loginEmail: async (email, pass) => {
      if (auth) await signInWithEmailAndPassword(auth, email, pass);
    },
    registerEmail: async (name, email, pass) => {
      if (!auth) return;
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      setUser({ uid: cred.user.uid, name, email });
      await saveProfile({ uid: cred.user.uid, name, email }).catch(() => {});
    },
    logout: async () => {
      if (auth) await signOut(auth);
    },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth fuera de AuthProvider');
  return c;
}

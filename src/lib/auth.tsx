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
import { auth, firebaseEnabled } from './firebase';

export type AppUser = { uid: string; name: string; email?: string; photo?: string };

type AuthCtx = {
  user: AppUser | null;
  loading: boolean;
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

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      setUser(
        u ? { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Entrenador', email: u.email ?? undefined, photo: u.photoURL ?? undefined } : null,
      );
      setLoading(false);
    });
  }, []);

  const value: AuthCtx = {
    user,
    loading,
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

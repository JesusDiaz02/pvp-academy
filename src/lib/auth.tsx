import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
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
import type { AccessDoc, AccessStatus } from './access';
import { codeDigits, OWNER_UID, saveProfile, saveTrainerInfo, type Profile } from './roles';

/** name = nickname de Pokémon GO si ya lo puso; si no, el nombre de la cuenta. */
export type AppUser = { uid: string; name: string; email?: string; photo?: string; trainerCode?: string };

type AuthCtx = {
  user: AppUser | null;
  loading: boolean;
  /** Coach del grupo: existe el documento admins/{uid} en Firestore. */
  isAdmin: boolean;
  /** Docente: maneja talleres, preguntas y calificaciones (existe el documento teachers/{uid}). */
  isTeacher: boolean;
  /** Personal: administrador (coach) o docente. */
  isStaff: boolean;
  /** Coach principal: el único que nombra o quita coaches y docentes. */
  isOwner: boolean;
  /** Le falta el nickname o el código de entrenador: hay que pedírselos antes de usar la app. */
  needsProfile: boolean;
  /** Puede usar la app: personal, o cuenta aprobada por el coach (pre-registro). */
  approved: boolean;
  /** Estado de su solicitud de acceso (null = todavía no la ha enviado). */
  access: AccessDoc | null;
  profile: Profile | null;
  loginGoogle: () => Promise<void>;
  loginEmail: (email: string, pass: string) => Promise<void>;
  registerEmail: (nickname: string, trainerCode: string, email: string, pass: string) => Promise<void>;
  saveTrainer: (nickname: string, trainerCode: string) => Promise<void>;
  logout: () => Promise<void>;
};

const Ctx = createContext<AuthCtx | null>(null);
const LOCAL_USER: AppUser = { uid: 'local', name: 'Entrenador local' };
type AccountUser = { uid: string; name: string; email?: string; photo?: string };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<AccountUser | null>(null);
  const [authReady, setAuthReady] = useState(!firebaseEnabled);
  const [isAdmin, setIsAdmin] = useState(!firebaseEnabled);
  const [adminReady, setAdminReady] = useState(false);
  const [isTeacher, setIsTeacher] = useState(false);
  const [teacherReady, setTeacherReady] = useState(false);
  /** undefined = cargando; null = todavía no tiene documento de perfil. */
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined);
  const [access, setAccess] = useState<AccessDoc | null | undefined>(undefined);
  const [registering, setRegistering] = useState(false);
  /** Si una lectura falla por la red, se reintenta en vez de creer que "no existe" (y pedir los datos otra vez). */
  const [retry, setRetry] = useState(0);
  const fails = useRef(0);
  /** Nickname recién registrado, para mostrarlo antes de que llegue el perfil de Firestore. */
  const [pendingNick, setPendingNick] = useState<string>();

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      const a = u ? { uid: u.uid, name: u.displayName || u.email?.split('@')[0] || 'Entrenador', email: u.email ?? undefined, photo: u.photoURL ?? undefined } : null;
      setAccount(a);
      setAuthReady(true);
      if (a) saveProfile(a).catch(() => {});
      else {
        setIsAdmin(false);
        setIsTeacher(false);
        setProfile(undefined);
      }
    });
  }, []);

  // Rol de coach y perfil, en vivo.
  useEffect(() => {
    if (!db || !account) return;
    setAdminReady(false);
    setTeacherReady(false);
    setProfile(undefined);
    setAccess(undefined);
    // Un error de lectura casi siempre es la red o el token que aún no llega: se reintenta unas veces antes de rendirse.
    let retrying = false;
    const failed = (fallback: () => void) => () => {
      if (fails.current < 5) {
        if (!retrying) {
          retrying = true;
          fails.current++;
          setTimeout(() => setRetry((n) => n + 1), 1500 * fails.current);
        }
        return;
      }
      fallback();
    };
    const ok = () => {
      fails.current = 0;
    };
    const offAccess = onSnapshot(
      doc(db, 'access', account.uid),
      (d) => {
        ok();
        setAccess(d.exists() ? (d.data() as AccessDoc) : null);
      },
      failed(() => setAccess(null)),
    );
    const offAdmin = onSnapshot(
      doc(db, 'admins', account.uid),
      (d) => {
        ok();
        setIsAdmin(d.exists());
        setAdminReady(true);
      },
      failed(() => {
        setIsAdmin(false);
        setAdminReady(true);
      }),
    );
    const offTeacher = onSnapshot(
      doc(db, 'teachers', account.uid),
      (d) => {
        ok();
        setIsTeacher(d.exists());
        setTeacherReady(true);
      },
      failed(() => {
        setIsTeacher(false);
        setTeacherReady(true);
      }),
    );
    const offProfile = onSnapshot(
      doc(db, 'users', account.uid),
      (d) => {
        ok();
        setProfile(d.exists() ? ({ ...(d.data() as Profile), uid: d.id } as Profile) : null);
      },
      failed(() => setProfile(null)),
    );
    return () => {
      offAccess();
      offAdmin();
      offTeacher();
      offProfile();
    };
  }, [account?.uid, retry]); // eslint-disable-line react-hooks/exhaustive-deps

  const user: AppUser | null = !firebaseEnabled
    ? LOCAL_USER
    : account && { ...account, name: profile?.nickname || pendingNick || account.name, trainerCode: profile?.trainerCode };
  const loading = firebaseEnabled && (!authReady || (!!account && (!adminReady || !teacherReady || profile === undefined || access === undefined)));
  const needsProfile = firebaseEnabled && !!account && !loading && !registering && !(profile?.nickname && profile?.trainerCode);

  const value: AuthCtx = {
    user,
    loading,
    isAdmin,
    isTeacher,
    isStaff: isAdmin || isTeacher,
    isOwner: firebaseEnabled ? account?.uid === OWNER_UID : true,
    needsProfile,
    approved: !firebaseEnabled || isAdmin || isTeacher || (access?.status as AccessStatus | undefined) === 'aprobado',
    access: access ?? null,
    profile: profile ?? null,
    loginGoogle: async () => {
      if (auth) await signInWithPopup(auth, new GoogleAuthProvider());
    },
    loginEmail: async (email, pass) => {
      if (auth) await signInWithEmailAndPassword(auth, email, pass);
    },
    registerEmail: async (nickname, trainerCode, email, pass) => {
      if (!auth) return;
      setRegistering(true); // evita mostrar "completa tu perfil" mientras se guarda
      setPendingNick(nickname);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        await updateProfile(cred.user, { displayName: nickname });
        await saveProfile({ uid: cred.user.uid, name: nickname, email, nickname, trainerCode: codeDigits(trainerCode) });
      } finally {
        setRegistering(false);
      }
    },
    saveTrainer: async (nickname, trainerCode) => {
      if (account) await saveTrainerInfo(account.uid, nickname, trainerCode);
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

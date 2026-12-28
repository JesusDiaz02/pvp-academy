import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { firebaseEnabled } from '../lib/firebase';
import TrainerFields from '../components/TrainerFields';
import { trainerValid } from '../lib/roles';

export default function Login() {
  const { user, loginGoogle, loginEmail, registerEmail } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [nickname, setNickname] = useState('');
  const [code, setCode] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [err, setErr] = useState('');

  if (!firebaseEnabled) return <p className="muted">Firebase no está configurado: estás en modo local.</p>;
  if (user && location.pathname === '/login') return <Navigate to="/" replace />;

  const run = (fn: () => Promise<void>) => async () => {
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(friendly((e as { code?: string }).code));
    }
  };

  return (
    <div className="card stack-sm login">
      <h2>{mode === 'login' ? 'Entrar' : 'Crear cuenta'}</h2>
      <button className="btn" onClick={run(loginGoogle)}>
        Continuar con Google
      </button>
      <p className="muted small center">o con correo</p>
      <form
        className="stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          run(() => (mode === 'login' ? loginEmail(email, pass) : registerEmail(nickname, code, email, pass)))();
        }}
      >
        {mode === 'register' && <TrainerFields nickname={nickname} code={code} onNickname={setNickname} onCode={setCode} />}
        <input required type="email" placeholder="Correo" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input required type="password" minLength={6} placeholder="Contraseña" value={pass} onChange={(e) => setPass(e.target.value)} />
        <button className="btn" disabled={mode === 'register' && !trainerValid(nickname, code)}>
          {mode === 'login' ? 'Entrar' : 'Registrarme'}
        </button>
      </form>
      {err && <p className="error small">{err}</p>}
      {mode === 'register' && <p className="muted small">Las cuentas nuevas son un pre-registro: el coach debe aprobarlas antes de que puedas usar la app.</p>}
      <button className="btn ghost small" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? '¿No tienes cuenta? Regístrate' : '¿Ya tienes cuenta? Entra'}
      </button>
    </div>
  );
}

function friendly(code?: string) {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Correo o contraseña incorrectos.';
    case 'auth/email-already-in-use':
      return 'Ese correo ya está registrado.';
    case 'auth/weak-password':
      return 'La contraseña debe tener al menos 6 caracteres.';
    case 'auth/popup-closed-by-user':
      return 'Cerraste la ventana de Google.';
    default:
      return `No se pudo iniciar sesión (${code ?? 'error'}).`;
  }
}

import { useState } from 'react';
import { useAuth } from '../lib/auth';
import { formatCode, trainerValid } from '../lib/roles';
import TrainerFields from '../components/TrainerFields';
import MoveLangSelect from '../components/MoveLangSelect';

/**
 * Perfil de entrenador. Con `first`, es la pantalla obligatoria que aparece la
 * primera vez (p. ej. al entrar con Google) hasta que ponga nickname y código.
 */
export default function Profile({ first = false }: { first?: boolean }) {
  const { profile, saveTrainer, user, logout } = useAuth();
  const [nickname, setNickname] = useState(profile?.nickname ?? '');
  const [code, setCode] = useState(profile?.trainerCode ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const unchanged = nickname === (profile?.nickname ?? '') && code === (profile?.trainerCode ?? '');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    try {
      await saveTrainer(nickname, code);
      setMsg('✅ Guardado');
    } catch (err) {
      setMsg(`⚠️ ${(err as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card stack-sm login" onSubmit={submit}>
      <h2>{first ? '¡Bienvenido! Completa tu perfil' : 'Mi perfil'}</h2>
      {first && <p className="small">Para usar la app necesitamos tu nickname y tu código de entrenador de Pokémon GO.</p>}
      <TrainerFields nickname={nickname} code={code} onNickname={setNickname} onCode={setCode} />
      <MoveLangSelect />
      <p className="muted small">
        Tu nickname es tu nombre dentro de la app. Tu código lo ven los coaches y, en un torneo, tus rivales (para agregarse como amigos y combatir).
      </p>
      <button className="btn" disabled={busy || !trainerValid(nickname, code) || unchanged}>
        {first ? 'Continuar' : 'Guardar'}
      </button>
      {msg && <span className="small">{msg}</span>}
      {!first && profile?.trainerCode && (
        <p className="muted small">
          Actual: <strong>{profile.nickname}</strong> · {formatCode(profile.trainerCode)}
        </p>
      )}
      <p className="muted small">
        Cuenta: {profile?.email ?? user?.email}{' '}
        {first && (
          <button type="button" className="btn ghost small" onClick={logout}>
            Salir
          </button>
        )}
      </p>
    </form>
  );
}

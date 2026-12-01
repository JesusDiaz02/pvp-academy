import { codeDigits, formatCode, NICK_RE, validCode } from '../lib/roles';

/** Campos de nickname y código de entrenador de Pokémon GO, con validación. */
export default function TrainerFields({ nickname, code, onNickname, onCode }: { nickname: string; code: string; onNickname: (v: string) => void; onCode: (v: string) => void }) {
  const nickBad = nickname !== '' && !NICK_RE.test(nickname);
  const codeBad = code !== '' && !validCode(code) && codeDigits(code).length >= 12;
  return (
    <>
      <label className="field">
        <span className="small">Nickname en Pokémon GO</span>
        <input required value={nickname} maxLength={15} autoComplete="nickname" placeholder="Ej. AshKetchum99" onChange={(e) => onNickname(e.target.value.replace(/\s/g, ''))} />
        {nickBad && <span className="error small">Solo letras y números, sin espacios (máx. 15).</span>}
      </label>
      <label className="field">
        <span className="small">Código de entrenador</span>
        <input
          required
          inputMode="numeric"
          placeholder="1234 5678 9012"
          value={formatCode(code)}
          onChange={(e) => onCode(codeDigits(e.target.value))}
        />
        <span className={`small ${codeBad ? 'error' : 'muted'}`}>En el juego: tu perfil → Amigos → Agregar amigo → "Tu código de entrenador". Son 12 dígitos.</span>
      </label>
    </>
  );
}

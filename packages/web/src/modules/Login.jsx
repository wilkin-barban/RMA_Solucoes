import { useState } from 'react';
import { api, parameterError } from '../api.js';
import BrandMark from '../components/BrandMark.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useErrorState();
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const session = await api.login(email, password);
      if (session.mfaRequired) { setMfaToken(session.mfaToken); setPassword(''); }
      else onSuccess(session);
    } catch (problem) {
      setError(problem?.status === 401 ? 'Credenciais inválidas. Verifique e tente novamente.' : parameterError(problem));
    } finally { setBusy(false); }
  }

  async function submitMfa(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try { onSuccess(await api.loginMfa({ mfaToken, code })); }
    catch (problem) { setError(problem?.payload?.error === 'invalid_mfa_code' ? 'Código de verificação inválido. Confira o aplicativo autenticador.' : parameterError(problem)); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={mfaToken ? submitMfa : submit} className="panel w-full max-w-sm p-6" aria-labelledby="login-title">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark size={36} />
          <div><h1 id="login-title" className="text-base font-semibold">Central Noturna</h1><p className="text-xs text-[#9FB3BF]">{mfaToken ? 'Verificação em duas etapas' : 'Acesso restrito ao operador'}</p></div>
        </div>
        {mfaToken ? <>
          <p className="mb-4 text-xs leading-relaxed text-[#9FB3BF]">Digite o código de 6 dígitos do seu aplicativo autenticador.</p>
          <label className="mb-4 block text-xs font-medium text-[#B9CBD5]">Código de verificação
            <input className="field mt-1 tabular" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required autoFocus value={code} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} />
          </label>
          <button className="btn btn-primary w-full" type="submit" disabled={busy || code.length !== 6}>{busy ? 'Verificando…' : 'Confirmar código'}</button>
          <button className="mt-3 w-full text-xs text-[#9FB3BF] underline" type="button" onClick={() => { setMfaToken(''); setCode(''); }}>Voltar ao login</button>
        </> : <>
          <label className="mb-3 block text-xs font-medium text-[#B9CBD5]">E-mail
            <input className="field mt-1" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
          </label>
          <label className="mb-4 block text-xs font-medium text-[#B9CBD5]">Senha
            <input className="field mt-1" type="password" autoComplete="current-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          <button className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        </>}
      </form>
    </main>
  );
}

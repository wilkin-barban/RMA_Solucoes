import { useState } from 'react';
import { api } from '../api.js';
import BrandMark from '../components/BrandMark.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useErrorState();
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      onSuccess(await api.login(email, password));
    } catch (problem) {
      setError(problem?.status === 401 ? 'Credenciais inválidas. Verifique e tente novamente.' : 'Não foi possível entrar agora. Verifique a conexão e tente novamente.');
    } finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6" aria-labelledby="login-title">
        <div className="mb-6 flex items-center gap-3">
          <BrandMark size={36} />
          <div><h1 id="login-title" className="text-base font-semibold">Central Noturna</h1><p className="text-xs text-[#9FB3BF]">Acesso restrito ao operador</p></div>
        </div>
        <label className="mb-3 block text-xs font-medium text-[#B9CBD5]">E-mail
          <input className="field mt-1" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
        </label>
        <label className="mb-4 block text-xs font-medium text-[#B9CBD5]">Senha
          <input className="field mt-1" type="password" autoComplete="current-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        <button className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}

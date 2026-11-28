import { useState } from 'react';
import { api } from '../api.js';

export default function Login({ onSuccess }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      onSuccess(await api.login(email, password));
    } catch {
      setError('Credenciais inválidas. Verifique e tente novamente.');
    } finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="panel w-full max-w-sm p-6" aria-labelledby="login-title">
        <div className="mb-6 flex items-center gap-3">
          <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="8" stroke="#E86F1A" strokeWidth="1.5" /><path d="M10 24V11h6a4.5 4.5 0 0 1 0 9h-4" stroke="#E6EEF3" strokeWidth="2" /><circle cx="23" cy="23" r="2.6" fill="#E86F1A" /></svg>
          <div><h1 id="login-title" className="text-base font-semibold">Central Noturna</h1><p className="text-xs text-[#9FB3BF]">Acesso restrito ao operador</p></div>
        </div>
        <label className="mb-3 block text-xs font-medium text-[#B9CBD5]">E-mail
          <input className="field mt-1" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} />
        </label>
        <label className="mb-4 block text-xs font-medium text-[#B9CBD5]">Senha
          <input className="field mt-1" type="password" autoComplete="current-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        {error && <p role="alert" className="mb-3 rounded-md border border-[#8A3A2A] bg-[#2A1712] px-3 py-2 text-xs text-[#F3B7A4]">{error}</p>}
        <button className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}

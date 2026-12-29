import { useState } from 'react';
import { api, parameterError } from '../api.js';
import { useErrorState } from '../components/DialogProvider.jsx';

const EMAIL_KEY = 'rma.login.email';
const REMEMBER_KEY = 'rma.login.remember';
const readLocal = key => { try { return window.localStorage.getItem(key); } catch { return null; } };
const writeLocal = (key, value) => { try { if (value) window.localStorage.setItem(key, value); else window.localStorage.removeItem(key); } catch { /* storage may be unavailable */ } };

/** The same form serves the first access and the extension of a session near its cap: the compact
 * variant replaces the whole-page shell inside the already signed-in application. */
function Shell({ compact, children }) {
  if (compact) return children;
  return <main className="flex min-h-screen items-center justify-center p-4">{children}</main>;
}

export default function Login({ onSuccess, notice = '', onCancel = null, compact = false, onForgotPassword = null }) {
  const [email, setEmail] = useState(() => readLocal(EMAIL_KEY) ?? '');
  const [remember, setRemember] = useState(() => readLocal(REMEMBER_KEY) === '1');
  const [password, setPassword] = useState('');
  const [mfaToken, setMfaToken] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  // «Esqueci minha senha» is not offered on load: it only appears after a login
  // attempt of this screen was refused with 429 (the server's login limiter) and
  // then stays visible for the rest of this mounted screen's life, so the blocked
  // operator keeps the way out in sight while the block lasts. A remount starts
  // hidden again until a new 429 lands.
  const [rateLimited, setRateLimited] = useState(false);
  const [error, setError] = useErrorState();
  // B2 (auditoria 2026-12): a refused credential is a fact of this form, so it is
  // read beside the fields that produced it; the blocking dialog stays for the
  // failures that are not the operator's typing (network, server, session).
  const [inlineError, setInlineError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(''); setInlineError('');
    try {
      const session = await api.login(email, password);
      if (session.mfaRequired) { setMfaToken(session.mfaToken); setPassword(''); }
      else complete(session);
    } catch (problem) {
      if (problem?.status === 401) setInlineError('Credenciais inválidas. Verifique e tente novamente.');
      else { if (problem?.status === 429) setRateLimited(true); setError(parameterError(problem)); }
    } finally { setBusy(false); }
  }

  function complete(session) {
    writeLocal(EMAIL_KEY, remember ? email.trim() : '');
    writeLocal(REMEMBER_KEY, remember ? '1' : '');
    onSuccess(session, remember);
  }

  async function submitMfa(event) {
    event.preventDefault();
    setBusy(true); setError(''); setInlineError('');
    try { complete(await (recovery ? api.loginRecovery({ mfaToken, code }) : api.loginMfa({ mfaToken, code }))); }
    catch (problem) {
      if (problem?.payload?.error === 'invalid_mfa_code') setInlineError('Código de verificação inválido. Confira o aplicativo autenticador.');
      else { if (problem?.status === 429) setRateLimited(true); setError(parameterError(problem)); }
    }
    finally { setBusy(false); }
  }

  const inlineAlert = inlineError ? <p className="inline-message inline-message--danger mb-4" role="alert">{inlineError}</p> : null;

  return <Shell compact={compact}>
    <form onSubmit={mfaToken ? submitMfa : submit} className="panel w-full max-w-sm p-6" aria-labelledby="login-title">
      <div className="mb-6 flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}favicon-192.png`} width="44" height="44" alt="RMA Soluções" className="rounded-[10px]" />
        <div><h1 id="login-title" className="text-base font-semibold">Central Noturna</h1><p className="text-xs text-muted">{mfaToken ? 'Verificação em duas etapas' : 'Acesso restrito ao operador'}</p></div>
      </div>
      {notice && <p className="login-notice mb-4" role="status">{notice}</p>}
      {mfaToken ? <>
        <p className="mb-4 text-sm leading-relaxed text-soft">{recovery ? 'Digite um código de recuperação não utilizado.' : 'Digite o código de 6 dígitos do seu aplicativo autenticador.'}</p>
        <label className="mb-4 block text-xs font-medium text-soft">{recovery ? 'Código de recuperação' : 'Código de verificação'}
          <input id="login-code" name="code" className="field mt-1 tabular" inputMode={recovery ? 'text' : 'numeric'} autoComplete="one-time-code" maxLength={recovery ? 14 : 6} required autoFocus value={code} onChange={event => setCode(recovery ? event.target.value.toUpperCase() : event.target.value.replace(/\D/g, '').slice(0, 6))} />
        </label>
        {inlineAlert}
        <button data-support-explain="login-confirm" className="btn btn-primary w-full" type="submit" disabled={busy || !code}>{busy ? 'Verificando…' : 'Confirmar código'}</button>
        <button data-support-explain={recovery?'login-app-code':'login-recovery-code'} className="mt-3 w-full text-xs text-muted underline" type="button" onClick={() => { setRecovery(!recovery); setCode(''); setError(''); setInlineError(''); }}>{recovery ? 'Usar código do aplicativo' : 'Usar código de recuperação'}</button>
        <button data-support-explain="login-back" className="mt-3 w-full text-xs text-muted underline" type="button" onClick={() => { setMfaToken(''); setCode(''); setError(''); setInlineError(''); }}>Voltar ao login</button>
      </> : <>
        <label className="mb-3 block text-xs font-medium text-soft">E-mail
          <input id="login-email" name="email" className="field mt-1" type="email" autoComplete="username" required autoFocus value={email} onChange={event => setEmail(event.target.value)} />
        </label>
        <label className="mb-4 block text-xs font-medium text-soft">Senha
          <input id="login-password" name="password" className="field mt-1" type="password" autoComplete="current-password" required minLength={8} value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        <label className="mb-3 flex items-start gap-2 text-xs text-soft"><input type="checkbox" className="mt-0.5" checked={remember} onChange={event => setRemember(event.target.checked)} /><span><strong>Lembrar sessão neste dispositivo</strong><small className="mt-0.5 block text-muted">O e-mail e a sessão serão lembrados. A senha não é armazenada.</small></span></label>
        {inlineAlert}
        <button data-support-explain="login-enter" className="btn btn-primary w-full" type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        {rateLimited && onForgotPassword && <button data-support-explain="login-forgot-password" className="mt-3 w-full text-xs text-muted underline" type="button" onClick={onForgotPassword}>Esqueci minha senha</button>}
      </>}
      {onCancel && <button data-support-explain="global-cancel" className="mt-3 w-full text-xs text-muted underline" type="button" onClick={onCancel}>Agora não</button>}
    </form>
  </Shell>;
}

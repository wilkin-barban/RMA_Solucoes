import { useState } from 'react';
import { api, parameterError } from '../api.js';

/**
 * Redefinição de senha de quem não consegue entrar (recuperação de senha).
 *
 * Via B (o formulário): um código da verificação em duas etapas — o de 6 dígitos
 * do aplicativo autenticador ou um código de recuperação — troca, pelo e-mail da
 * conta, um pedido de redefinição de 10 minutos; com ele, a nova senha entra e o
 * servidor devolve uma sessão nova, igual à do login. Todo código recusado mostra
 * a mensagem genérica do servidor, palavra por palavra: esta tela nunca diz se a
 * conta existe ou se tem a verificação ativa.
 *
 * Via A (só instruções, sem formulário): quem autorizou o celular no aplicativo
 * Android redefine a senha lá dentro, confirmando com a impressão digital ou o
 * rosto; a web só explica o caminho.
 */
const serverMessage = problem => (typeof problem?.payload?.message === 'string' && problem.payload.message.trim() ? problem.payload.message.trim() : null);

export default function PasswordRecovery({ onSuccess, onBack }) {
  const [step, setStep] = useState('verify');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [passwords, setPasswords] = useState({ newPassword: '', confirmPassword: '' });
  const [inlineError, setInlineError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submitVerify(event) {
    event.preventDefault();
    setBusy(true); setInlineError('');
    try {
      const result = await api.passwordResetVerify(email.trim(), code.trim());
      if (typeof result?.resetToken !== 'string' || !result.resetToken) {
        setInlineError('Não foi possível concluir a verificação. Tente novamente.');
        return;
      }
      setResetToken(result.resetToken);
      setCode('');
      setStep('reset');
    } catch (problem) {
      // Anti-enumeration: the server's generic wording is shown as it came; a 429
      // keeps its own wait message, also from the server when it sent one.
      setInlineError(serverMessage(problem) ?? parameterError(problem));
    } finally { setBusy(false); }
  }

  async function submitReset(event) {
    event.preventDefault();
    setInlineError('');
    if (passwords.newPassword !== passwords.confirmPassword) {
      setInlineError('A confirmação não confere com a nova senha.');
      return;
    }
    setBusy(true);
    try {
      const session = await api.passwordReset({ resetToken, newPassword: passwords.newPassword, client: 'web' });
      onSuccess(session, false);
    } catch (problem) {
      if (problem?.status === 401) {
        // The reset request expired or was superseded: back to the code step.
        setInlineError(serverMessage(problem) ?? parameterError(problem));
        setResetToken('');
        setPasswords({ newPassword: '', confirmPassword: '' });
        setStep('verify');
      } else if (problem?.status === 429) {
        setInlineError(serverMessage(problem) ?? parameterError(problem));
      } else {
        setInlineError(parameterError(problem));
      }
    } finally { setBusy(false); }
  }

  function startOver() {
    setStep('verify'); setResetToken(''); setCode('');
    setPasswords({ newPassword: '', confirmPassword: '' });
    setInlineError('');
  }

  const inlineAlert = inlineError ? <p className="inline-message inline-message--danger mb-4" role="alert">{inlineError}</p> : null;

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-md">
        <section className="panel p-6" aria-labelledby="password-recovery-title">
          <div className="mb-6 flex items-center gap-3">
            <img src={`${import.meta.env.BASE_URL}favicon-192.png`} width="44" height="44" alt="RMA Soluções" className="rounded-[10px]" />
            <div>
              <h1 id="password-recovery-title" className="text-base font-semibold">Recuperar senha</h1>
              <p className="text-xs text-muted">{step === 'verify' ? 'Confirme que é você com um código' : 'Escolha a nova senha'}</p>
            </div>
          </div>

          {step === 'verify' ? (
            <form onSubmit={submitVerify}>
              <p className="mb-4 text-sm leading-relaxed text-soft">Informe o e-mail da sua conta e um código da verificação em duas etapas: o código de 6 dígitos do aplicativo autenticador ou um código de recuperação que você guardou.</p>
              <label className="mb-3 block text-xs font-medium text-soft">E-mail
                <input id="recovery-email" name="email" className="field mt-1" type="email" autoComplete="username" required autoFocus value={email} onChange={event => setEmail(event.target.value)} />
              </label>
              <label className="mb-4 block text-xs font-medium text-soft">Código do aplicativo ou de recuperação
                <input id="recovery-code" name="code" className="field mt-1 tabular" autoComplete="one-time-code" required value={code} onChange={event => setCode(event.target.value.toUpperCase())} />
              </label>
              {inlineAlert}
              <button data-support-explain="password-recovery-verify" className="btn btn-primary w-full" type="submit" disabled={busy || !email.trim() || !code.trim()}>{busy ? 'Verificando…' : 'Verificar código'}</button>
            </form>
          ) : (
            <form onSubmit={submitReset}>
              <p className="mb-4 text-sm leading-relaxed text-soft">Código confirmado. Escolha a nova senha: ao salvar, você entra no painel com ela e os outros acessos abertos são encerrados.</p>
              <label className="mb-3 block text-xs font-medium text-soft">Nova senha
                <input id="recovery-new-password" name="newPassword" className="field mt-1" type="password" autoComplete="new-password" required minLength={8} maxLength={200} autoFocus value={passwords.newPassword} onChange={event => setPasswords(previous => ({ ...previous, newPassword: event.target.value }))} />
              </label>
              <label className="mb-4 block text-xs font-medium text-soft">Confirmar nova senha
                <input id="recovery-confirm-password" name="confirmPassword" className="field mt-1" type="password" autoComplete="new-password" required minLength={8} maxLength={200} value={passwords.confirmPassword} onChange={event => setPasswords(previous => ({ ...previous, confirmPassword: event.target.value }))} />
              </label>
              {inlineAlert}
              <button data-support-explain="password-recovery-reset" className="btn btn-primary w-full" type="submit" disabled={busy || !passwords.newPassword || !passwords.confirmPassword}>{busy ? 'Salvando…' : 'Salvar nova senha e entrar'}</button>
              <button data-support-explain="password-recovery-restart" className="mt-3 w-full text-xs text-muted underline" type="button" onClick={startOver}>Começar novamente com outro código</button>
            </form>
          )}
          <button data-support-explain="login-back" className="mt-3 w-full text-xs text-muted underline" type="button" onClick={onBack}>Voltar ao login</button>
        </section>

        <section className="panel mt-4 p-6" aria-labelledby="password-recovery-android-title">
          <h2 id="password-recovery-android-title" className="text-sm font-semibold">Recuperar pelo aplicativo Android</h2>
          <p className="mt-2 text-sm leading-relaxed text-soft">Se você autorizou o seu celular no aplicativo Android da Central Noturna, também pode redefinir a senha por lá, sem código:</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-soft">
            <li>Abra o aplicativo Android e entre em <strong>Minha Conta</strong>.</li>
            <li>Toque em <strong>«Redefinir senha»</strong> e confirme com a sua impressão digital ou o seu rosto.</li>
            <li>Escolha a nova senha: você continua dentro do aplicativo, já com a senha nova.</li>
          </ol>
          <p className="mt-2 text-sm leading-relaxed text-soft">Depois, para entrar aqui na web, use a senha nova que você acabou de criar no aplicativo.</p>
        </section>
      </div>
    </main>
  );
}

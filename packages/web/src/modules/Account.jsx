import { useState } from 'react';
import { api, parameterError } from '../api.js';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

export default function Account({ shared }) {
  const { user, onUserChange, onLogout } = shared;
  const [profile, setProfile] = useState({ name: user?.name ?? '', email: user?.email ?? '', currentPassword: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState('');
  const [mfaEnabled, setMfaEnabled] = useState(Boolean(user?.mfaEnabled));
  const [mfaSetup, setMfaSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaDisable, setMfaDisable] = useState({ password: '', code: '' });
  const [regenerate, setRegenerate] = useState(false);
  const [regenerateFields, setRegenerateFields] = useState({ password: '', code: '' });
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [confirmationUncertain, setConfirmationUncertain] = useState(false);
  const [copied, setCopied] = useState('');
  const [error, report] = useErrorState();
  const dialog = useDialog();

  const emailChanged = profile.email.trim().toLowerCase() !== (user?.email ?? '').toLowerCase();

  async function saveProfile(event) {
    event.preventDefault();
    report('');
    if (emailChanged && !profile.currentPassword) {
      report('Informe a senha atual para alterar o e-mail de acesso.');
      return;
    }
    setBusy('profile');
    try {
      const updated = await api.updateProfile({ name: profile.name, email: profile.email, ...(emailChanged ? { currentPassword: profile.currentPassword } : {}) });
      if (updated.sessionsRevoked) { await dialog.notify('Dados atualizados. Entre novamente com o novo e-mail.'); onLogout(); return; }
      onUserChange(updated);
      setProfile({ name: updated.name, email: updated.email, currentPassword: '' });
      await dialog.notify('Seus dados foram atualizados.');
    } catch (problem) { report(parameterError(problem)); } finally { setBusy(''); }
  }

  async function startMfa() {
    setBusy('mfa'); report('');
    try { setMfaSetup(await api.mfaSetup()); setMfaCode(''); }
    catch (problem) { report(parameterError(problem)); }
    finally { setBusy(''); }
  }

  async function enableMfa(event) {
    event.preventDefault(); setBusy('mfa'); report('');
    try {
      const enabled = await api.mfaEnable(mfaCode);
      setMfaEnabled(true); setMfaSetup(null); setMfaCode('');
      setRecoveryCodes({ codes: enabled.recoveryCodes, logout: true });
    } catch (problem) { report(parameterError(problem)); }
    finally { setBusy(''); }
  }

  async function generateRecovery(event) {
    event.preventDefault(); setBusy('mfa'); report('');
    try {
      const result = await api.mfaRecoveryCodes(regenerateFields);
      setRegenerateFields({ password: '', code: '' }); setRegenerate(false); setConfirmationUncertain(false);
      setRecoveryCodes({ codes: result.recoveryCodes, logout: false, confirmationToken: result.confirmationToken });
    } catch (problem) { report(parameterError(problem)); }
    finally { setBusy(''); }
  }

  async function confirmCodes() {
    setBusy('mfa'); report('');
    try { await api.mfaRecoveryConfirm(recoveryCodes.confirmationToken); setRecoveryCodes(null); setConfirmationUncertain(false); }
    catch (problem) {
      const uncertain = confirmationUncertain || !problem?.status || problem.status >= 500;
      setConfirmationUncertain(uncertain);
      report(uncertain ? 'Não foi possível confirmar os códigos. Verifique a conexão e tente confirmar novamente antes de descartar: os códigos anteriores continuam válidos até a confirmação.' : parameterError(problem));
    }
    finally { setBusy(''); }
  }

  async function copyCodes() {
    try { await navigator.clipboard.writeText(recoveryCodes.codes.join('\n')); setCopied('Códigos copiados.'); }
    catch { setCopied('Não foi possível copiar. Selecione e copie os códigos manualmente.'); }
  }

  async function disableMfa(event) {
    event.preventDefault(); setBusy('mfa'); report('');
    try {
      await api.mfaDisable(mfaDisable);
      setMfaEnabled(false); setMfaDisable({ password: '', code: '' });
      await dialog.notify('Verificação em duas etapas desativada. Entre novamente.');
      onLogout();
    } catch (problem) { report(parameterError(problem)); }
    finally { setBusy(''); }
  }

  async function savePassword(event) {
    event.preventDefault();
    report('');
    if (passwords.newPassword !== passwords.confirmPassword) {
      report('A confirmação não confere com a nova senha.');
      return;
    }
    setBusy('password');
    try {
      await api.changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await dialog.notify('Senha alterada. Entre novamente com a nova senha.');
      onLogout();
    } catch (problem) { report(parameterError(problem)); } finally { setBusy(''); }
  }

  if (recoveryCodes) return (
    <section className="panel account-panel" aria-labelledby="recovery-title">
      <h1 id="recovery-title">Códigos de recuperação</h1>
      <p className="text-xs">Guarde estes códigos em local seguro. Eles não serão mostrados novamente. Cada código só pode ser usado uma vez.</p>
      <div className="account-mfa-secret">{recoveryCodes.codes.map(code => <code key={code}>{code}</code>)}</div>
      <div className="flex flex-wrap gap-2"><button className="btn" type="button" onClick={copyCodes}>Copiar códigos</button><button className="btn btn-primary" type="button" disabled={busy === 'mfa'} onClick={recoveryCodes.logout ? onLogout : confirmCodes}>{recoveryCodes.logout ? 'Já salvei, sair' : 'Confirmar códigos'}</button>{!recoveryCodes.logout && <button className="btn" type="button" disabled={busy === 'mfa' || confirmationUncertain} onClick={() => { setRecoveryCodes(null); setCopied(''); }}>Descartar</button>}</div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {copied && <p role="status">{copied}</p>}
    </section>
  );

  return (
    <section aria-labelledby="account-title">
      <div className="module-head">
        <h1 id="account-title">Minha conta</h1>
        <div className="flex items-center gap-3">
          <span>{user?.email}</span>
          <HelpButton moduleId="account" />
        </div>
      </div>
      {error && <p className="account-error mb-4" role="alert">{error}</p>}
      <div className="account-grid items-start">
        <form onSubmit={saveProfile} className="panel account-panel">
          <div className="account-panel-head">
            <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5 20c.6-3.6 3-5.5 7-5.5s6.4 1.9 7 5.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
            <div><h2 className="text-sm font-semibold">Dados de acesso</h2><p className="mt-1 text-xs text-[#9FB3BF]">O nome aparece no painel; o e-mail é o seu login.</p></div>
          </div>
          <div className="account-fields">
            <label className="text-xs text-[#9FB3BF]">Nome completo<input className="field mt-1" required maxLength="120" autoComplete="name" value={profile.name} onChange={event => setProfile({ ...profile, name: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">E-mail de acesso<input className="field mt-1" required type="email" maxLength="200" autoComplete="email" value={profile.email} onChange={event => setProfile({ ...profile, email: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Senha atual<span className="account-field-note">necessária apenas para alterar o e-mail</span><input className="field mt-1" type="password" maxLength="200" autoComplete="current-password" value={profile.currentPassword} onChange={event => setProfile({ ...profile, currentPassword: event.target.value })} /></label>
          </div>
          <div className="account-actions"><button className="btn btn-primary" type="submit" disabled={busy === 'profile'}>{busy === 'profile' ? 'Salvando…' : 'Salvar dados'}</button></div>
        </form>

        <form onSubmit={savePassword} className="panel account-panel">
          <div className="account-panel-head">
            <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
            <div><h2 className="text-sm font-semibold">Alterar senha</h2><p className="mt-1 text-xs text-[#9FB3BF]">Ao alterar, todas as sessões abertas serão encerradas.</p></div>
          </div>
          <div className="account-fields">
            <label className="text-xs text-[#9FB3BF]">Senha atual<input className="field mt-1" required type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={event => setPasswords({ ...passwords, currentPassword: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Nova senha<input className="field mt-1" required minLength="8" maxLength="200" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={event => setPasswords({ ...passwords, newPassword: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Confirmar nova senha<input className="field mt-1" required minLength="8" maxLength="200" type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={event => setPasswords({ ...passwords, confirmPassword: event.target.value })} /></label>
          </div>
          <div className="account-actions"><button className="btn btn-primary" type="submit" disabled={busy === 'password'}>{busy === 'password' ? 'Alterando…' : 'Alterar senha'}</button></div>
          <p className="account-security">Depois da alteração, entre novamente com a nova senha.</p>
        </form>
      </div>

      <section className="panel account-panel account-mfa mt-4" aria-labelledby="account-mfa-title">
        <div className="account-panel-head">
          <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.2 7.5-8 9-4.8-1.5-8-4.5-8-9V6z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
          <div><h2 id="account-mfa-title" className="text-sm font-semibold">Verificação em duas etapas</h2><p className="mt-1 text-xs text-[#9FB3BF]">Opcional. Adiciona um código de 6 dígitos do aplicativo autenticador ao login.</p></div>
          <span className={`status ${mfaEnabled ? 'status-BILLED' : 'status-DRAFT'} ml-auto`}>{mfaEnabled ? 'Ativa' : 'Desativada'}</span>
        </div>
        {!mfaEnabled && !mfaSetup && <div className="account-actions"><button className="btn btn-primary" type="button" onClick={startMfa} disabled={busy === 'mfa'}>{busy === 'mfa' ? 'Preparando…' : 'Ativar verificação em duas etapas'}</button></div>}
        {mfaSetup && <form onSubmit={enableMfa} className="account-fields">
          <p className="text-xs leading-relaxed text-[#CFE0E9]">Abra o aplicativo autenticador, adicione uma conta pelo código abaixo e informe o código gerado.</p>
          <div className="account-mfa-secret"><span>Chave manual</span><code>{mfaSetup.secret}</code></div>
          <a className="text-xs text-[#8ED9B6] underline" href={mfaSetup.otpauth}>Abrir no aplicativo autenticador</a>
          <label className="text-xs text-[#9FB3BF]">Código de 6 dígitos<input className="field mt-1 tabular" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <div className="flex flex-wrap gap-2"><button className="btn btn-primary" type="submit" disabled={busy === 'mfa' || mfaCode.length !== 6}>Confirmar ativação</button><button className="btn" type="button" onClick={() => { setMfaSetup(null); setMfaCode(''); }}>Cancelar</button></div>
        </form>}
        {mfaEnabled && <>
          <button className="btn" type="button" onClick={() => setRegenerate(!regenerate)}>Gerar novos códigos de recuperação</button>
          {regenerate && <form onSubmit={generateRecovery} className="account-fields">
            <p className="text-xs">Os códigos anteriores funcionarão até confirmar os novos códigos.</p>
            <div className="account-mfa-grid"><label className="text-xs">Senha atual para gerar códigos<input className="field mt-1" type="password" required value={regenerateFields.password} onChange={event => setRegenerateFields(previous => ({ ...previous, password: event.target.value }))} /></label><label className="text-xs">Código atual para gerar códigos<input className="field mt-1" required maxLength="14" value={regenerateFields.code} onChange={event => setRegenerateFields(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} /></label></div>
            <button className="btn btn-primary" type="submit" disabled={busy === 'mfa'}>Gerar códigos</button>
          </form>}
          <form onSubmit={disableMfa} className="account-fields">
          <p className="text-xs leading-relaxed text-[#CFE0E9]">Para desativar, confirme a senha atual e um código do aplicativo ou de recuperação. Todas as sessões serão encerradas.</p>
          <div className="account-mfa-grid"><label className="text-xs text-[#9FB3BF]">Senha atual para desativar<input className="field mt-1" type="password" required value={mfaDisable.password} onChange={event => setMfaDisable(previous => ({ ...previous, password: event.target.value }))} /></label><label className="text-xs text-[#9FB3BF]">Código atual para desativar<input className="field mt-1 tabular" autoComplete="one-time-code" maxLength="14" required value={mfaDisable.code} onChange={event => setMfaDisable(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} /></label></div>
          <div className="account-actions"><button className="btn" type="submit" disabled={busy === 'mfa'}>Desativar verificação</button></div>
        </form></>}
      </section>
    </section>
  );
}

import { useState } from 'react';
import { api, parameterError } from '../api.js';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

export default function Account({ shared }) {
  const { user, onUserChange, onLogout } = shared;
  const [profile, setProfile] = useState({ name: user?.name ?? '', email: user?.email ?? '', currentPassword: '' });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [busy, setBusy] = useState('');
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
      onUserChange(updated);
      setProfile({ name: updated.name, email: updated.email, currentPassword: '' });
      await dialog.notify('Seus dados foram atualizados.');
    } catch (problem) { report(parameterError(problem)); } finally { setBusy(''); }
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
    </section>
  );
}

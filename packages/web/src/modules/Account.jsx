import { useCallback, useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const twoDigits = value => String(value).padStart(2, '0');
/** Session timestamps arrive as instants, so they are read in the operator's own clock. */
const stamp = (value, seconds = false) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const time = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}${seconds ? `:${twoDigits(date.getSeconds())}` : ''}`;
  return `${twoDigits(date.getDate())}/${twoDigits(date.getMonth() + 1)}/${date.getFullYear()} às ${time}`;
};
/** A missing date is stated as unknown: it is never rendered as an empty row or a guess. */
const UNKNOWN_STAMP = 'não informado pelo servidor';
const sessionDate = (prefix, value, seconds = false) => `${prefix} ${stamp(value, seconds) || UNKNOWN_STAMP}`;
/** A session is named by when it started: its opaque id is never shown nor announced. */
const sessionLabel = (session, seconds = false) => {
  const started = stamp(session?.startedAt, seconds);
  return started ? `a sessão iniciada em ${started}` : '';
};
const newLabelStore = () => ({ labels: new Map(), objects: new WeakMap(), undated: 0, anonymous: 0 });
/** A stable identity per row for the component lifetime; a raw id is only ever a map key. */
const sessionKey = (store, session) => {
  const id = typeof session?.id === 'string' && session.id ? session.id : '';
  if (id) return `id:${id}`;
  let key = store.objects.get(session);
  if (!key) { store.anonymous += 1; key = `row:${store.anonymous}`; store.objects.set(session, key); }
  return key;
};
/**
 * A name is allocated once per session and kept for the component lifetime, so a refresh, a
 * reorder or a revocation never renames a surviving row. A new name that would repeat an
 * allocated one gains the exact second and then a free ordinal. Undated sessions get a
 * monotonic number instead of a list position. Raw ids are used only as keys, never rendered.
 */
const allocateSessionLabels = (sessions, store) => {
  const used = new Set([...store.labels.values()].map(label => label.name));
  return sessions.map(session => {
    const key = sessionKey(store, session);
    const stored = store.labels.get(key);
    if (stored) return stored;
    const minute = sessionLabel(session);
    let label;
    if (!minute) {
      store.undated += 1;
      label = { name: `a sessão ${store.undated}`, seconds: false };
    } else if (!used.has(minute)) {
      label = { name: minute, seconds: false };
    } else {
      const precise = sessionLabel(session, true);
      if (!used.has(precise)) {
        label = { name: precise, seconds: true };
      } else {
        let ordinal = 2;
        while (used.has(`${precise} (${ordinal})`)) ordinal += 1;
        label = { name: `${precise} (${ordinal})`, seconds: true };
      }
    }
    store.labels.set(key, label);
    used.add(label.name);
    return label;
  });
};
/**
 * The whole list is one authoritative answer: a single malformed row makes every absence in it
 * untrustworthy, so it is refused instead of being filtered into a false "empty". The shape
 * mirrors SessionSummary: non-empty unique ids, the three instants as non-empty strings (the
 * display layer still labels an unparseable instant as unknown) and a boolean current.
 */
const isSessionRow = session => session !== null && typeof session === 'object' && !Array.isArray(session)
  && typeof session.id === 'string' && session.id.trim().length > 0
  && typeof session.startedAt === 'string' && session.startedAt.length > 0
  && typeof session.lastRefreshedAt === 'string' && session.lastRefreshedAt.length > 0
  && typeof session.expiresAt === 'string' && session.expiresAt.length > 0
  && typeof session.current === 'boolean';
const validSessionList = value => {
  if (!Array.isArray(value) || !value.every(isSessionRow)) return null;
  const ids = value.map(session => session.id);
  return new Set(ids).size === ids.length ? value : null;
};
/**
 * `SessionRevocationPartial` is an identity claim, not a hint: it states the revocation was applied
 * and, as a boolean, whether the caller revoked its own session. A body that carries the error code
 * without those exact fields proves neither outcome, so its `current` is never coerced into one and a
 * missing one is never replaced by the local row mark. Such an answer is unconfirmed and only the
 * validated session list can settle it.
 */
const appliedPartialRevocation = payload => payload !== null && typeof payload === 'object'
  && payload.error === 'session_revocation_partial'
  && payload.revocationApplied === true
  && payload.partial === true
  && typeof payload.current === 'boolean';
/**
 * A device key row is what the recovery list renders: a non-empty unique id, a label that
 * may be null (the Android app does not have to name the phone), the authorization instant
 * and a last-use instant that stays null until the key really reset the password. As with
 * the session list, one malformed row makes the whole answer untrustworthy.
 */
const isDeviceKeyRow = key => key !== null && typeof key === 'object' && !Array.isArray(key)
  && typeof key.id === 'string' && key.id.trim().length > 0
  && (typeof key.label === 'string' || key.label === null)
  && typeof key.createdAt === 'string' && key.createdAt.length > 0
  && (typeof key.lastUsedAt === 'string' || key.lastUsedAt === null);
const validDeviceKeyList = value => {
  if (!Array.isArray(value) || !value.every(isDeviceKeyRow)) return null;
  const ids = value.map(key => key.id);
  return new Set(ids).size === ids.length ? value : null;
};
const createdReading = (status, value) => {
  if (value) return `Conta criada em ${stamp(value)}.`;
  if (status === 'loading') return 'Conta criada: carregando a data do servidor…';
  if (status === 'error') return 'Conta criada: não foi possível carregar a data do servidor.';
  return 'Conta criada: a data não foi informada pelo servidor.';
};

export default function Account({ shared }) {
  const { user, onUserChange, onLogout } = shared;
  // The login answer may already carry the creation date; when it does not, this module reads
  // `/me` once so the date is visible immediately after signing in.
  const needsCreatedAt = !user?.createdAt;
  // A revoked session is already over server-side, so the shell drops its local state instead of
  // announcing a second sign-out with the token the server just refused.
  const endLocalSession = shared.onSessionRevoked ?? onLogout;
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
  const [createdAt, setCreatedAt] = useState(user?.createdAt ?? '');
  const [createdAtStatus, setCreatedAtStatus] = useState(user?.createdAt ? 'ready' : 'loading');
  const [sessions, setSessions] = useState([]);
  const [, redrawSessionExpiry] = useState(0);
  const [sessionsStatus, setSessionsStatus] = useState('loading');
  const [sessionsError, setSessionsError] = useState('');
  const [revoking, setRevoking] = useState(-1);
  const [labelStore] = useState(newLabelStore);
  const [deviceKeys, setDeviceKeys] = useState([]);
  const [deviceKeysStatus, setDeviceKeysStatus] = useState('loading');
  const [deviceKeysError, setDeviceKeysError] = useState('');
  const [revokeKeyId, setRevokeKeyId] = useState('');
  const [revokePassword, setRevokePassword] = useState('');
  const [revokeError, setRevokeError] = useState('');
  const [revokingKey, setRevokingKey] = useState(false);
  const alive = useRef(true);
  const loadToken = useRef(0);
  const deviceLoadToken = useRef(0);
  const [error, report] = useErrorState();
  const dialog = useDialog();

  useEffect(() => {
    // StrictMode mounts, cleans up and mounts again; reactivating the flag keeps the simulated
    // remount from discarding every answer. Bumping the token invalidates requests started by
    // the previous mount, so a stale list answer cannot overwrite the current one.
    alive.current = true;
    return () => { alive.current = false; loadToken.current += 1; };
  }, []);

  useEffect(() => {
    if (!needsCreatedAt) return undefined;
    let active = true;
    api.me()
      .then(me => {
        if (!active) return;
        const value = typeof me?.createdAt === 'string' ? me.createdAt : '';
        setCreatedAt(value);
        setCreatedAtStatus(value ? 'ready' : 'missing');
      })
      .catch(() => { if (active) setCreatedAtStatus('error'); });
    return () => { active = false; };
  }, [needsCreatedAt]);

  // Until an answer lands, the list is unknown, not empty: a failure states the reason instead of
  // claiming that this access has no sessions.
  const loadSessions = useCallback(async () => {
    const token = loadToken.current + 1;
    loadToken.current = token;
    const stillCurrent = () => alive.current && token === loadToken.current;
    setSessionsStatus('loading'); setSessionsError('');
    try {
      const result = await api.sessions();
      if (!stillCurrent()) return { ok: false, stale: true, sessions: [] };
      const list = validSessionList(result?.sessions);
      if (!list) {
        setSessionsStatus('error');
        setSessionsError('Não foi possível carregar suas sessões: a resposta não trouxe uma lista válida. Ela não está vazia; tente novamente.');
        return { ok: false, sessions: [] };
      }
      setSessions(list);
      setSessionsStatus('ready');
      return { ok: true, sessions: list };
    } catch (problem) {
      if (!stillCurrent()) return { ok: false, stale: true, sessions: [] };
      setSessionsStatus('error');
      setSessionsError(problem?.status === 401 || problem?.status === 403
        ? 'A sessão atual não tem acesso à lista de sessões. Entre novamente para consultá-la.'
        : 'Não foi possível carregar suas sessões agora. A lista não é vazia: ela ainda não foi lida. Verifique a conexão e tente novamente.');
      return { ok: false, sessions: [] };
    }
  }, []);

  useEffect(() => { loadSessions(); }, [loadSessions]);

  // Same discipline as the session list: until an answer lands, the list of devices
  // authorized to reset the password is unknown, never "empty".
  const loadDeviceKeys = useCallback(async () => {
    const token = deviceLoadToken.current + 1;
    deviceLoadToken.current = token;
    const stillCurrent = () => alive.current && token === deviceLoadToken.current;
    setDeviceKeysStatus('loading'); setDeviceKeysError('');
    try {
      const result = await api.deviceKeys();
      if (!stillCurrent()) return { ok: false, stale: true };
      const list = validDeviceKeyList(result?.deviceKeys);
      if (!list) {
        setDeviceKeysStatus('error');
        setDeviceKeysError('Não foi possível carregar os dispositivos autorizados: a resposta não trouxe uma lista válida. Ela não está vazia; tente novamente.');
        return { ok: false };
      }
      setDeviceKeys(list);
      setDeviceKeysStatus('ready');
      return { ok: true };
    } catch (problem) {
      if (!stillCurrent()) return { ok: false, stale: true };
      setDeviceKeysStatus('error');
      setDeviceKeysError(problem?.status === 401 || problem?.status === 403
        ? 'A sessão atual não tem acesso à lista de dispositivos autorizados. Entre novamente para consultá-la.'
        : 'Não foi possível carregar os dispositivos autorizados agora. A lista não é vazia: ela ainda não foi lida. Verifique a conexão e tente novamente.');
      return { ok: false };
    }
  }, []);

  useEffect(() => { loadDeviceKeys(); }, [loadDeviceKeys]);

  async function revokeDeviceKey(event, key) {
    event.preventDefault();
    setRevokeError('');
    setRevokingKey(true);
    try {
      await api.revokeDeviceKey(key.id, revokePassword);
      if (!alive.current) return;
      setDeviceKeys(list => list.filter(item => item.id !== key.id));
      setRevokeKeyId(''); setRevokePassword('');
      await dialog.notify('Dispositivo revogado. Ele não poderá mais ser usado para redefinir sua senha.');
    } catch (problem) {
      if (!alive.current) return;
      if (problem?.status === 404) {
        // Already gone server-side: the authoritative list replaces the stale row.
        await loadDeviceKeys();
        if (!alive.current) return;
        setRevokeKeyId(''); setRevokePassword('');
        await dialog.notify('Este dispositivo já não estava mais autorizado. A lista foi atualizada.');
        return;
      }
      setRevokeError(parameterError(problem));
    } finally { if (alive.current) setRevokingKey(false); }
  }
  useEffect(() => {
    // The server already omits expired sessions, but the page may remain open
    // across an expiry. Update the display locally; never revoke a session here.
    let timer;
    const syncExpiry = () => {
      clearTimeout(timer);
      const now = Date.now();
      const next = Math.min(...sessions.map(session => Date.parse(session.expiresAt)).filter(value => value > now));
      if (Number.isFinite(next)) timer = setTimeout(syncExpiry, Math.min(next - now, 2_147_483_647));
      redrawSessionExpiry(value => value + 1);
    };
    syncExpiry();
    window.addEventListener('focus', syncExpiry);
    document.addEventListener('visibilitychange', syncExpiry);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', syncExpiry);
      document.removeEventListener('visibilitychange', syncExpiry);
    };
  }, [sessions]);

  async function reconcileRevocation(session, signOutWhenGone) {
    // A missing, malformed or contradictory answer proves nothing: only a fresh authoritative
    // read can say whether this session is gone, so the operator never sees a guess as a fact.
    const listed = await loadSessions();
    if (!alive.current) return;
    if (!listed.ok) {
      report('Não foi possível confirmar se a sessão foi encerrada, e a lista de sessões não pôde ser relida agora. Verifique a conexão e tente novamente.');
      return;
    }
    if (!listed.sessions.some(item => item.id === session.id)) {
      if (signOutWhenGone) { endLocalSession(); return; }
      await dialog.notify('Sessão encerrada. A lista de sessões foi relida e este acesso não aparece mais.');
      return;
    }
    report('Não foi possível confirmar o encerramento: o servidor não respondeu com uma confirmação. A lista de sessões foi relida e ainda mostra este acesso.');
  }

  async function endSession(session, index, name) {
    const current = Boolean(session?.current);
    report('');
    const confirmed = await dialog.confirm(
      current
        ? 'Esta é a sessão que você está usando agora. Encerrar desconecta este acesso imediatamente e pede um novo login.'
        : `Encerrar ${name}? Esse acesso será desconectado imediatamente e vai precisar de um novo login para voltar.`,
      current ? 'Encerrar esta sessão e sair' : 'Encerrar sessão'
    );
    if (!confirmed) return;
    setBusy('session'); setRevoking(index);
    try {
      const result = await api.revokeSession(session.id);
      if (!alive.current) return;
      // A success is only conclusive when it states, as a boolean, whether this access was the
      // session revoked. Anything else is reconciled with the authoritative list.
      const conclusive = result && typeof result === 'object' && result.success === true && typeof result.current === 'boolean';
      if (!conclusive) {
        await reconcileRevocation(session, current);
        return;
      }
      if (result.current !== current) {
        if (result.current) { endLocalSession(); return; }
        // The server denies that the revoked row was this access: the local mark was stale.
        await reconcileRevocation(session, false);
        return;
      }
      // Nothing local is worth waiting for once the session in use is gone from the server.
      if (result.current) { endLocalSession(); return; }
      setSessions(list => list.filter(item => item.id !== session.id));
      await dialog.notify('Sessão encerrada. O acesso encerrado precisará de um novo login.');
    } catch (problem) {
      if (!alive.current) return;
      const status = Number(problem?.status);
      if (status === 404) {
        // The session is already gone server-side; a row marked as this access must not survive it.
        if (current) { endLocalSession(); return; }
        const listed = await loadSessions();
        if (!alive.current) return;
        await dialog.notify(listed.ok
          ? 'Esta sessão já não existe. A lista de sessões foi atualizada.'
          : 'Esta sessão já não existe, mas não foi possível atualizar a lista de sessões agora.');
        return;
      }
      if (status === 409 && problem.payload?.error === 'session_revocation_partial') {
        // The server did apply the revocation; it only refuses to claim a cutoff it cannot prove,
        // because a sessionless token minted before session ids existed expires on its own. The
        // server owns `current`, so the local session ends only when it says so as the contract
        // requires a boolean — never from a truthy value or a missing field.
        if (!appliedPartialRevocation(problem.payload)) {
          await reconcileRevocation(session, current);
          return;
        }
        if (problem.payload.current) { endLocalSession(); return; }
        const until = stamp(problem.payload.noSidAccessPossibleUntil);
        await dialog.notify(until
          ? `Sessão encerrada. Ela não pode mais ser renovada nem usar o acesso com identificação de sessão. Um acesso antigo emitido sem identificação de sessão ainda pode funcionar até ${until}; ele expira sozinho nesse prazo.`
          : 'Sessão encerrada. Ela não pode mais ser renovada nem usar o acesso com identificação de sessão. Um acesso antigo emitido sem identificação de sessão pode continuar funcionando até expirar por conta própria.');
        loadSessions();
        return;
      }
      if (status === 401 || status === 403) {
        report('A sessão atual não permitiu encerrar esse acesso. Entre novamente e tente outra vez.');
        return;
      }
      if (Number.isInteger(status) && status >= 400 && status < 500) {
        report('O servidor recusou encerrar esta sessão agora. Nada foi encerrado; tente novamente.');
        return;
      }
      // A lost, network or 5xx answer says nothing about the session: never claim it is still open.
      // The authoritative list is read again so the operator sees what the server really holds.
      await reconcileRevocation(session, current);
    } finally { setBusy(''); setRevoking(-1); }
  }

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
      <div className="flex flex-wrap gap-2"><button data-support-explain="account-copy-recovery" className="btn" type="button" onClick={copyCodes}>Copiar códigos</button><button data-support-explain="account-recovery-confirm" className="btn btn-primary" type="button" disabled={busy === 'mfa'} onClick={recoveryCodes.logout ? onLogout : confirmCodes}>{recoveryCodes.logout ? 'Já salvei, sair' : 'Confirmar códigos'}</button>{!recoveryCodes.logout && <button data-support-explain="account-recovery-discard" className="btn" type="button" disabled={busy === 'mfa' || confirmationUncertain} onClick={() => { setRecoveryCodes(null); setCopied(''); }}>Descartar</button>}</div>
      {error && <p className="account-error" role="alert">{error}</p>}
      {copied && <p className="inline-message inline-message--success" role="status">{copied}</p>}
    </section>
  );

  const sessionLabels = allocateSessionLabels(sessions, labelStore);
  const sessionNow = Date.now();
  const isExpired = session => Date.parse(session.expiresAt) <= sessionNow;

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
      <div className="account-grid">
        <form onSubmit={saveProfile} className="panel account-panel" data-account-card="profile">
          <div className="account-panel-head">
            <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M5 20c.6-3.6 3-5.5 7-5.5s6.4 1.9 7 5.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
            <div><h2 className="text-sm font-semibold">Dados de acesso</h2><p className="mt-1 text-sm leading-relaxed text-soft">O nome aparece no painel; o e-mail é o seu login.</p></div>
          </div>
          <p className="account-field-note" role="status">{createdReading(createdAtStatus, createdAt)}</p>
          <div className="account-fields">
            <label className="text-xs text-muted">Nome completo<input className="field mt-1" required maxLength="120" autoComplete="name" value={profile.name} onChange={event => setProfile({ ...profile, name: event.target.value })} /></label>
            <label className="text-xs text-muted">E-mail de acesso<input className="field mt-1" required type="email" maxLength="200" autoComplete="email" value={profile.email} onChange={event => { const email = event.target.value; setProfile(previous => ({ ...previous, email, ...(email.trim().toLowerCase() === (user?.email ?? '').toLowerCase() ? { currentPassword: '' } : {}) })); }} /></label>
            {/* Only an e-mail change needs it (auditoria 17/12, H7): e-mail plus current-password
                at rest reads as a login form, so the browser autofilled a masked password nobody
                asked for. Reverting the e-mail clears it again; the password change form is untouched. */}
            {emailChanged && <label className="text-xs text-muted">Senha atual<span className="account-field-note">necessária apenas para alterar o e-mail</span><input className="field mt-1" type="password" maxLength="200" autoComplete="current-password" value={profile.currentPassword} onChange={event => setProfile({ ...profile, currentPassword: event.target.value })} /></label>}
          </div>
          <div className="account-actions"><button data-support-target="account-profile" className="btn btn-primary" type="submit" disabled={busy === 'profile'}>{busy === 'profile' ? 'Salvando…' : 'Salvar dados'}</button></div>
        </form>

        <form onSubmit={savePassword} className="panel account-panel" data-account-card="password">
          <div className="account-panel-head">
            <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
            <div><h2 className="text-sm font-semibold">Alterar senha</h2><p className="mt-1 text-sm leading-relaxed text-soft">Ao alterar, todas as sessões abertas serão encerradas.</p></div>
          </div>
          <div className="account-fields">
            <label className="text-xs text-muted">Senha atual<input className="field mt-1" required type="password" autoComplete="current-password" value={passwords.currentPassword} onChange={event => setPasswords({ ...passwords, currentPassword: event.target.value })} /></label>
            <label className="text-xs text-muted">Nova senha<input className="field mt-1" required minLength="8" maxLength="200" type="password" autoComplete="new-password" value={passwords.newPassword} onChange={event => setPasswords({ ...passwords, newPassword: event.target.value })} /></label>
            <label className="text-xs text-muted">Confirmar nova senha<input className="field mt-1" required minLength="8" maxLength="200" type="password" autoComplete="new-password" value={passwords.confirmPassword} onChange={event => setPasswords({ ...passwords, confirmPassword: event.target.value })} /></label>
          </div>
          <div className="account-actions"><button data-support-target="account-password" className="btn btn-primary" type="submit" disabled={busy === 'password'}>{busy === 'password' ? 'Alterando…' : 'Alterar senha'}</button></div>
          <p className="account-security">Depois da alteração, entre novamente com a nova senha.</p>
        </form>

        <section className="panel account-panel account-sessions" data-account-card="sessions" aria-labelledby="account-sessions-title">
        <div className="account-panel-head">
          <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 8v4l3 2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
          <div><h2 id="account-sessions-title" className="text-sm font-semibold">Sessões abertas</h2><p className="mt-1 text-sm leading-relaxed text-soft">Apenas as sessões do seu acesso. Encerrar uma sessão a desconecta imediatamente.</p></div>
        </div>
        {sessionsStatus === 'loading' && sessions.length === 0 ? <p className="inline-message inline-message--info" role="status">Carregando sessões…</p> : null}
        {sessionsError ? <p className="account-error" role="alert">{sessionsError}</p> : null}
        {sessions.length > 0 ? <ul className="account-fields account-session-list">
          {sessions.map((session, index) => {
            const label = sessionLabels[index];
            const expired = isExpired(session);
            const name = session.current ? 'esta sessão' : label.name;
            return (
              <li key={session.id ?? index} className="account-session-item">
                <p className="text-xs font-semibold">{session.current ? 'Esta sessão' : 'Outra sessão'}{expired ? ' · Expirada' : ''}</p>
                <p className="account-field-note">{sessionDate('Iniciada em', session.startedAt, label.seconds)}</p>
                <p className="account-field-note">{sessionDate('Renovada por último em', session.lastRefreshedAt)}</p>
                <p className="account-field-note">{sessionDate(expired ? 'Expirou em' : 'Expira em', session.expiresAt)}</p>
                {(!expired || revoking === index) && <div className="account-actions"><button data-support-target={session.current?'account-session-current':'account-session'} className="btn" type="button" aria-label={`Encerrar ${name}`} disabled={busy === 'session'} onClick={() => endSession(session, index, name)}>{revoking === index ? 'Encerrando…' : session.current ? 'Encerrar e sair' : 'Encerrar'}</button></div>}
              </li>
            );
          })}
        </ul> : null}
        {sessionsStatus === 'ready' && sessions.length === 0 ? <p className="account-sessions-note text-xs">O servidor não informou nenhuma sessão ativa, então esta lista não foi confirmada.</p> : null}
        {sessionsStatus === 'error' || (sessionsStatus === 'ready' && sessions.length === 0) ? <div className="account-actions"><button data-support-target="account-retry-sessions" className="btn" type="button" onClick={loadSessions} disabled={busy === 'session'}>Tentar novamente</button></div> : null}
        {sessionsStatus === 'ready' && sessions.length > 0 && !sessions.some(session => !session.current && !isExpired(session)) ? <p className="account-sessions-note text-xs">Nenhuma outra sessão está aberta neste acesso.</p> : null}
        </section>

        <section className="panel account-panel account-mfa" data-account-card="mfa" aria-labelledby="account-mfa-title">
        <div className="account-panel-head">
          <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l8 3v6c0 4.5-3.2 7.5-8 9-4.8-1.5-8-4.5-8-9V6z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
          <div><h2 id="account-mfa-title" className="text-sm font-semibold">Verificação em duas etapas</h2><p className="mt-1 text-sm leading-relaxed text-soft">Opcional. Adiciona um código de 6 dígitos do aplicativo autenticador ao login.</p><p className="mt-1 text-sm leading-relaxed text-soft">Os códigos de recuperação são exibidos uma única vez, quando você os gera. Esta tela nunca mostra códigos antigos: se você perdeu o conjunto atual, gere um novo.</p></div>
          <span className={`status ${mfaEnabled ? 'status-BILLED' : 'status-DRAFT'} ml-auto`}>{mfaEnabled ? 'Ativa' : 'Desativada'}</span>
        </div>
        {!mfaEnabled && !mfaSetup && <div className="account-actions"><button data-support-explain="account-authenticator" className="btn btn-primary" type="button" onClick={startMfa} disabled={busy === 'mfa'}>{busy === 'mfa' ? 'Preparando…' : 'Ativar verificação em duas etapas'}</button></div>}
        {mfaSetup && <form onSubmit={enableMfa} className="account-fields">
          <p className="text-sm leading-relaxed text-soft">Abra o aplicativo autenticador, adicione uma conta pelo código abaixo e informe o código gerado.</p>
          <div className="account-mfa-secret"><span>Chave manual</span><code>{mfaSetup.secret}</code></div>
          <a data-support-target="account-mfa" className="text-xs text-success underline" href={mfaSetup.otpauth}>Abrir no aplicativo autenticador</a>
          <label className="text-xs text-muted">Código de 6 dígitos<input className="field mt-1 tabular" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" required value={mfaCode} onChange={event => setMfaCode(event.target.value.replace(/\D/g, '').slice(0, 6))} /></label>
          <div className="flex flex-wrap gap-2"><button data-support-explain="account-mfa-confirm" className="btn btn-primary" type="submit" disabled={busy === 'mfa' || mfaCode.length !== 6}>Confirmar ativação</button><button data-support-target="account-mfa-cancel" className="btn" type="button" onClick={() => { setMfaSetup(null); setMfaCode(''); }}>Cancelar</button></div>
        </form>}
        {mfaEnabled && <>
          <button data-support-target="account-recovery" className="btn" type="button" onClick={() => setRegenerate(!regenerate)}>Gerar novos códigos de recuperação</button>
          {regenerate && <form onSubmit={generateRecovery} className="account-fields">
            <p className="text-xs">Os códigos anteriores funcionarão até confirmar os novos códigos.</p>
            <div className="account-mfa-grid"><label className="text-xs">Senha atual para gerar códigos<input className="field mt-1" type="password" required value={regenerateFields.password} onChange={event => setRegenerateFields(previous => ({ ...previous, password: event.target.value }))} /></label><label className="text-xs">Código atual para gerar códigos<input className="field mt-1" required maxLength="14" value={regenerateFields.code} onChange={event => setRegenerateFields(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} /></label></div>
            <button data-support-explain="account-regenerate-confirm" className="btn btn-primary" type="submit" disabled={busy === 'mfa'}>Gerar códigos</button>
          </form>}
          <form onSubmit={disableMfa} className="account-fields">
          <p className="text-sm leading-relaxed text-soft">Para desativar, confirme a senha atual e um código do aplicativo ou de recuperação. Todas as sessões serão encerradas.</p>
          <div className="account-mfa-grid"><label className="text-xs text-muted">Senha atual para desativar<input className="field mt-1" type="password" required value={mfaDisable.password} onChange={event => setMfaDisable(previous => ({ ...previous, password: event.target.value }))} /></label><label className="text-xs text-muted">Código atual para desativar<input className="field mt-1 tabular" autoComplete="one-time-code" maxLength="14" required value={mfaDisable.code} onChange={event => setMfaDisable(previous => ({ ...previous, code: event.target.value.toUpperCase() }))} /></label></div>
          <div className="account-actions"><button data-support-explain="account-mfa-disable" className="btn btn-danger" type="submit" disabled={busy === 'mfa'}>Desativar verificação</button></div>
        </form></>}
        </section>

        <section className="panel account-panel account-devices" data-account-card="devices" aria-labelledby="account-devices-title">
        <div className="account-panel-head">
          <span className="account-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="7" y="2.5" width="10" height="19" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M11 18.5h2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg></span>
          <div><h2 id="account-devices-title" className="text-sm font-semibold">Dispositivos autorizados para recuperar a senha</h2><p className="mt-1 text-sm leading-relaxed text-soft">Celulares que você autorizou no aplicativo Android a redefinir sua senha confirmando com a impressão digital ou o rosto. Revogar um dispositivo impede que ele seja usado para isso.</p></div>
        </div>
        {deviceKeysStatus === 'loading' && deviceKeys.length === 0 ? <p className="inline-message inline-message--info" role="status">Carregando dispositivos…</p> : null}
        {deviceKeysError ? <p className="account-error" role="alert">{deviceKeysError}</p> : null}
        {deviceKeys.length > 0 ? <ul className="account-fields account-session-list">
          {deviceKeys.map(key => {
            const name = typeof key.label === 'string' && key.label.trim() ? key.label.trim() : 'Dispositivo sem nome';
            const revokingThis = revokeKeyId === key.id;
            return (
              <li key={key.id} className="account-session-item">
                <p className="text-xs font-semibold">{name}</p>
                <p className="account-field-note">{sessionDate('Autorizado em', key.createdAt)}</p>
                <p className="account-field-note">{key.lastUsedAt ? sessionDate('Último uso em', key.lastUsedAt) : 'Último uso: ainda não foi usado para redefinir a senha.'}</p>
                {!revokingThis && <div className="account-actions"><button data-support-target="account-device-revoke" className="btn" type="button" aria-label={`Revogar ${name}`} onClick={() => { setRevokeKeyId(key.id); setRevokePassword(''); setRevokeError(''); }}>Revogar autorização</button></div>}
                {revokingThis && <form onSubmit={event => revokeDeviceKey(event, key)} className="account-fields">
                  <p className="text-xs">Para revogar, confirme sua senha atual. O dispositivo perde a autorização na hora e a senha da conta não muda.</p>
                  <label className="text-xs text-muted">Senha atual<input className="field mt-1" type="password" required autoComplete="current-password" value={revokePassword} onChange={event => setRevokePassword(event.target.value)} /></label>
                  {revokeError && <p className="account-error" role="alert">{revokeError}</p>}
                  <div className="flex flex-wrap gap-2"><button data-support-explain="account-device-revoke-confirm" className="btn btn-danger" type="submit" disabled={revokingKey || !revokePassword}>{revokingKey ? 'Revogando…' : 'Confirmar revogação'}</button><button data-support-target="account-device-revoke-cancel" className="btn" type="button" disabled={revokingKey} onClick={() => { setRevokeKeyId(''); setRevokePassword(''); setRevokeError(''); }}>Cancelar</button></div>
                </form>}
              </li>
            );
          })}
        </ul> : null}
        {deviceKeysStatus === 'ready' && deviceKeys.length === 0 ? <p className="account-sessions-note text-xs">Nenhum dispositivo autorizado. A autorização é feita no aplicativo Android, em Minha Conta: depois disso, o celular pode redefinir sua senha com a impressão digital ou o rosto.</p> : null}
        {deviceKeysStatus === 'error' ? <div className="account-actions"><button data-support-target="account-retry-devices" className="btn" type="button" onClick={loadDeviceKeys}>Tentar novamente</button></div> : null}
        </section>
      </div>
    </section>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, applyRefreshOutcome, clearSession, createRateCache, createScopeRefresh, escapeLockedPayments, getSessionExpiresAt, hasSession, reconcileScope, renewSession, setExpiredHandler, setRefreshBlockedHandler, setSession } from './api.js';
import Login from './modules/Login.jsx';
import PasswordRecovery from './modules/PasswordRecovery.jsx';
import { clientScope, readStoredScope, storeScope } from './modules/moduleScope.js';
import Overview from './modules/Overview.jsx';
import Entries from './modules/Entries.jsx';
import Equipment from './modules/Equipment.jsx';
import Parameters from './modules/Parameters.jsx';
import Trash from './modules/Trash.jsx';
import Account from './modules/Account.jsx';
import Closing from './modules/Closing.jsx';
import History from './modules/History.jsx';
import { currentMonth } from './format.js';
import { contractTypeLabel } from './modules/parameters/contractLabel.js';
import { monthForContract } from './modules/parameters/contractMonths.js';
import { useDialog } from './components/DialogProvider.jsx';
import NotificationCenter from './components/NotificationCenter.jsx';
import Support, { mascotPreference, rememberMascot, SupportMascot } from './modules/Support.jsx';
import { createReminderGate } from './modules/support-reminders.mjs';
import { createRadarGate, issueMessage } from './modules/support-assistance.mjs';
import { aiIsAvailable } from './modules/support-identity.mjs';


const modules = [
  { id: 'overview', label: 'Visão geral', Icon: IconGrid },
  { id: 'entries', label: 'Lançamentos', Icon: IconClock },
  { id: 'equipment', label: 'Equipamentos', Icon: IconGear },
  { id: 'parameters', label: 'Parâmetros', Icon: IconSlider },
  { id: 'closing', label: 'Fechamento', Icon: IconFile },
  { id: 'history', label: 'Histórico', Icon: IconHistory },
  { id: 'trash', label: 'Lixeira', Icon: IconTrash },
  { id: 'account', label: 'Minha conta', Icon: IconUser },
  { id: 'support', label: 'Suporte', Icon: IconFile }
];

// A session ends eight hours after the login, whatever happens in between, and the server enforces
// that cap on every token. The shell announces it before it happens, because a silent sign-out can
// lose a half-filled form; the only extension is a new session, started by authenticating again.
const SESSION_WARNING_MS = 10 * 60_000;
const CAP_NOTICE = 'Sua sessão de 8 horas terminou. Entre novamente para continuar.';
const ENDED_NOTICE = 'Sua sessão foi encerrada. Entre novamente para continuar.';
const clockLabel = value => new Date(value).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const remainingLabel = milliseconds => {
  const minutes = Math.ceil(Math.max(0, milliseconds) / 60_000);
  if (minutes > 1) return `faltam ${minutes} min`;
  return minutes === 1 ? 'falta 1 min' : 'falta menos de 1 min';
};
const blockedMessage = blocked => blocked.phase === 'profile' ? 'Sua sessão foi renovada e continua salva neste navegador, mas não foi possível carregar seu perfil. Tente novamente.'
  : blocked.reason === 'ambiguous' ? 'O servidor pode ter renovado sua sessão, mas a resposta não chegou. Por segurança, o mesmo pedido de renovação não será reenviado. Entre novamente para continuar.'
    : 'O servidor não renovou sua sessão agora. Ela continua salva neste navegador; tente novamente.';

// Keeping the previous account's scope is a privilege, so the identity has to be proven first: a
// missing or malformed account never counts as the same operator. Two usable ids are authoritative;
// without them, both sides need a nonempty e-mail. Anything else fails closed.
const accountIdentity = account => {
  const rawId = account?.id;
  const id = typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : typeof rawId === 'string' ? rawId.trim() : '';
  const email = typeof account?.email === 'string' ? account.email.trim().toLowerCase() : '';
  return { id, email };
};
const sameAccountIdentity = (current, next) => {
  if (!current || !next) return false;
  const before = accountIdentity(current), after = accountIdentity(next);
  if (before.id && after.id) return before.id === after.id;
  return Boolean(before.email) && before.email === after.email;
};

function IconGrid() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="2" y="2" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="10" y="2" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="2" y="10" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="10" y="10" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconClock() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" /><path d="M9 5v4.2l2.6 1.6" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconGear() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.5" /><path d="M9 1.8v2.1M9 14.1v2.1M1.8 9h2.1M14.1 9h2.1M3.9 3.9l1.5 1.5M12.6 12.6l1.5 1.5M14.1 3.9l-1.5 1.5M5.4 12.6l-1.5 1.5" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconSlider() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.5" /><circle cx="6" cy="5" r="1.8" fill="currentColor" /><circle cx="12" cy="9" r="1.8" fill="currentColor" /><circle cx="8" cy="13" r="1.8" fill="currentColor" /></svg>; }
function IconTrash() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M3 5h12M7 2h4M5 5l.7 10h6.6L13 5M7.5 7.5v5M10.5 7.5v5" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconUser() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="6" r="2.7" stroke="currentColor" strokeWidth="1.5" /><path d="M3.8 15c.5-2.7 2.3-4.1 5.2-4.1s4.7 1.4 5.2 4.1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>; }
function IconHistory() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" /><path d="M9 5v4l3 2M3 3v3h3" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconFile() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 2h6l4 4v10H4z" stroke="currentColor" strokeWidth="1.5" /><path d="M10 2v4h4M6.5 11h5M6.5 13.5h3" stroke="currentColor" strokeWidth="1.5" /></svg>; }

export default function App() {
  const [user, setUser] = useState(null);
  const [active, setActive] = useState('overview');
  const [clientId, setClientId] = useState('');
  const [contractId, setContractId] = useState('');
  // Auditoria final 17/12: ONE client context for the whole panel, restored
  // per user on reload (moduleScope.js). Per-module selections made the
  // operator land on another client when switching modules.
  const [month, setMonth] = useState(currentMonth());
  const [dataRevision, setDataRevision] = useState(0);
  const refreshData = useCallback(() => setDataRevision(value => value + 1), []);
  // A pending or unresolved payment owns the shell navigation: the closing module and the wizard
  // report it here, so unmounting them through the sidebar, the account module or a user logout is
  // never possible without an explicit decision. The escape marks the involved closing for a fresh
  // verification and only releases this shell lock: the form itself stays gated on return.
  const [paymentLock, setPaymentLock] = useState(false);
  const [paymentEscaped, setPaymentEscaped] = useState(false);
  const paymentLockRef = useRef(false);
  const paymentEscapedRef = useRef(false);
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);
  // One answer instead of two flags: until the first scope read lands, the lists are unknown, not
  // empty. Claiming "nothing registered" before that answer is the transient empty state H41.
  const [scopeStatus, setScopeStatus] = useState('loading');
  // Whether a successful answer has ever been rendered. A first failure leaves the shell without
  // data, so the modules must not render their empty states; a later failure keeps them mounted so
  // a half-filled form is never discarded by a failed background refresh.
  const [scopeResolved, setScopeResolved] = useState(false);
  // The failure callback is created once per sessionKey, so it cannot read the state above: this ref
  // is the honest "a first answer already landed" signal for deciding what a later failure keeps.
  const scopeResolvedRef = useRef(false);
  // The module unmounts on every navigation, so a disclosure the operator opened would collapse on
  // return. The choice lives in the shell and only Overview reads it; Closing keeps its own panel.
  const [overviewBreakdownOpen, setOverviewBreakdownOpen] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(getSessionExpiresAt());
  const [sessionWarning, setSessionWarning] = useState(null);
  const [refreshBlocked, setRefreshBlocked] = useState(null);
  const [retryingSession, setRetryingSession] = useState(false);
  const [extendOpen, setExtendOpen] = useState(false);
  const [loginNotice, setLoginNotice] = useState('');
  // The signed-out shell has exactly two screens: the login and, reached only from
  // the «Esqueci minha senha» link the login shows after a 429, the password
  // recovery. There is no router in this app, so the switch is this flag.
  const [passwordRecoveryOpen, setPasswordRecoveryOpen] = useState(false);
  const [restoring, setRestoring] = useState(hasSession());
  const [supportVisibility, setSupportVisibility] = useState(null);
  const [supportEpoch, setSupportEpoch] = useState(0);
  const [supportVisit, setSupportVisit] = useState(null);
  const [supportIssue, setSupportIssue] = useState(null);
  const supportIdentity = accountIdentity(user).id;
  const supportOwner = supportIdentity ? JSON.stringify([supportIdentity,sessionKey]) : '';
  const [supportStatus, setSupportStatus] = useState(null);
  const supportStatusRequest = useRef(0);
  const supportSettings = supportOwner && supportStatus?.owner === supportOwner ? supportStatus.settings : null;
  const [supportStatusError, setSupportStatusError] = useState(null);
  const reloadSupport = useCallback(async () => {
    if (!supportOwner) return;
    const request = ++supportStatusRequest.current;
    try {
      const settings = await api.supportStatus();
      if (request === supportStatusRequest.current) {
        setSupportStatus({owner:supportOwner,settings});
        setSupportStatusError(null);
      }
    } catch (error) {
      if (request === supportStatusRequest.current) {
        setSupportStatus({owner:supportOwner,settings:null});
        setSupportStatusError({owner:supportOwner,error});
      }
    }
  },[supportOwner]);
  useEffect(() => {
    if (!supportOwner) return;
    const refresh = () => { if (document.visibilityState !== 'hidden') void reloadSupport(); };
    void reloadSupport();
    const timer = setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    return () => {
      ++supportStatusRequest.current;
      clearInterval(timer);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);
    };
  },[supportOwner,reloadSupport]);
  const acceptSupportSettings = settings => {
    ++supportStatusRequest.current;
    setSupportStatus({owner:supportOwner,settings});
    setSupportStatusError(null);
    setSupportEpoch(n=>n+1);
  };
  const issueContextRef = useRef(null);
  const radarGate = useMemo(() => createRadarGate(), [user?.id, sessionKey]);
  const reminderGate = useMemo(() => createReminderGate(), [user?.id, sessionKey]);
  const dialog = useDialog();
  useEffect(() => { if (!supportIdentity) { setSupportVisibility(null); setSupportIssue(null); } }, [supportIdentity]);
  useEffect(() => {
    if (!supportIssue) return;
    const timer=setTimeout(() => setSupportIssue(current=>current===supportIssue?null:current),Math.max(0,supportIssue.at+900000-Date.now()));
    return () => clearTimeout(timer);
  }, [supportIssue]);
  const dialogRef = useRef(dialog);
  dialogRef.current = dialog;
  const clearContractOnRefresh = useRef(false);
  const scopeRef = useRef({ clientId, contractId });
  scopeRef.current = { clientId, contractId };
  const monthRef = useRef(month);
  monthRef.current = month;
  paymentLockRef.current = paymentLock;
  paymentEscapedRef.current = paymentEscaped;

  useEffect(() => { if (!paymentLock) setPaymentEscaped(false); }, [paymentLock]);

  const resetScope = useCallback(() => {
    scopeRef.current = { clientId: '', contractId: '' };
    clearContractOnRefresh.current = false;
    setClients([]); setContracts([]); setClientId(''); setContractId('');
    setScopeStatus('loading'); setScopeResolved(false); scopeResolvedRef.current = false; setOverviewBreakdownOpen(false);
  }, []);

  // Santa Clara review (29/12/2026): every contract carries its vigências, so the one contract
  // label can name the vigência span in any view without each view fetching rates on its own.
  // A contract whose rates fail to load keeps no rates and its label falls back to the creation
  // month; the scope load itself must not fail over a label.
  const refreshScope = useMemo(() => {
    const rateCache = createRateCache(id => api.rates(id));
    const loadScopeLists = async () => {
      const [clientList, contractList] = await Promise.all([api.clients(), api.contracts()]);
      return [clientList, await rateCache.load(contractList)];
    };
    const refresh = createScopeRefresh(
      loadScopeLists,
      (problem) => {
        // A definitive denial is not a transient list failure: the session ends and no previous scope
        // survives it. Only the transient failures below may keep the operator's work.
        if (problem?.status === 401 || problem?.status === 403) { clearSession(); resetScope(); setUser(null); return; }
        // A later transient failure keeps the lists, the selection and the mounted module: clearing
        // them would discard a half-filled form and show an empty account that is not real. The
        // operator is told the data may be stale and can retry.
        if (scopeResolvedRef.current) {
          setScopeStatus('error');
          dialogRef.current?.notify('Não foi possível atualizar clientes e contratos. A alteração pode ter sido salva; atualize a lista antes de continuar.');
          return;
        }
        // A first answer that never arrived: nothing is known, so nothing is claimed as empty.
        setClients([]); setContracts([]); setClientId(''); setContractId('');
        setScopeStatus('error');
      },
      ([clientList, contractList]) => {
        setClients([...clientList].sort((a, b) => String(a.name ?? '').localeCompare(String(b.name ?? ''), 'pt-BR', { numeric: true })) );
        setContracts(contractList);
        const selection = reconcileScope(clientList, contractList, scopeRef.current.clientId, scopeRef.current.contractId);
        setClientId(selection.clientId);
        const resolvedContractId = clearContractOnRefresh.current && !scopeRef.current.contractId ? '' : selection.contractId;
        setContractId(resolvedContractId);
        // The month follows the contract on the first read and whenever reconciliation moves
        // the selection to another contract: a stored or default month outside that contract's
        // vigência would open Visão geral, Lançamentos and Fechamento on zeros (Wilkin,
        // 01/01/2027). A refresh that keeps the same contract never moves the operator's month.
        if (!scopeResolvedRef.current || resolvedContractId !== scopeRef.current.contractId) {
          const followed = monthForContract(monthRef.current, contractList.find(contract => contract.id === resolvedContractId));
          if (followed !== monthRef.current) setMonth(followed);
        }
        clearContractOnRefresh.current = false;
        scopeResolvedRef.current = true; setScopeResolved(true); setScopeStatus('ready');
      }
    );
    refresh.invalidateRates = id => rateCache.invalidate(id);
    return refresh;
  }, [sessionKey, resetScope]);

  // The local half of a sign-out, in one place: it is also the whole sign-out when the server has
  // already revoked the session in use (account › sessions), so no dead token is sent again.
  const endLocalSession = useCallback(() => {
    setPaymentLock(false);
    refreshScope.deactivate(); resetScope();
    clearSession();
    setRefreshBlocked(null); setSessionWarning(null); setExtendOpen(false);
    setSessionExpiresAt(null);
    setUser(null);
  }, [refreshScope, resetScope]);
  // R3-001: the local half never waits for the network, so a stalled or unanswered sign-out can never
  // keep the operator signed in. The server is told once, with the credential this closing session held:
  // `api.logout` reads it when the request is built, before the clear below, so neither a renewal nor the
  // next login of this tab can be announced in its place.
  const logout = useCallback(async notice => {
    const notified = api.logout().catch(() => { /* session may already be gone */ });
    endLocalSession();
    setLoginNotice(notice ?? '');
    await notified;
  }, [endLocalSession]);
  const signOut = useCallback(() => logout(''), [logout]);
  const expireAtCap = useCallback(() => logout(CAP_NOTICE), [logout]);

  // One place where a real session starts: the first login and the extension that replaces a
  // session near its cap. The extension keeps the mounted module and the selected scope, so the
  // operator continues from the same place after proving the credentials again.
  const storeSession = useCallback((session, remember) => {
    // The extension keeps the mounted module and the selected scope only when the new session
    // proves the same operator. A different, missing or malformed account must never inherit the
    // previous account's lists, selection or open form: the scope is dropped before the session is
    // applied.
    if (!sameAccountIdentity(user, session?.user)) { refreshScope.deactivate(); resetScope(); }
    const persistence = setSession(session, { remember });
    setSessionKey(key => key + 1);
    setSessionExpiresAt(session.sessionExpiresAt ?? null);
    setRefreshBlocked(null); setSessionWarning(null); setExtendOpen(false); setLoginNotice('');
    setUser(session.user);
    setDataRevision(value => value + 1);
    if ((remember && (persistence.fallback || !persistence.stored)) || (!remember && !persistence.stored)) {
      dialogRef.current?.notify(remember ? 'Não foi possível lembrar a sessão neste navegador. Ela continuará válida enquanto esta aba permanecer aberta.' : 'A sessão está ativa, mas este navegador não permitiu guardá-la para uma próxima visita.');
    }
    return persistence;
  }, [user, refreshScope, resetScope]);

  const retryProfile = useCallback(async () => {
    try {
      const profile = await api.me({ retry: false });
      setSessionKey(key => key + 1); setSessionExpiresAt(getSessionExpiresAt()); setRefreshBlocked(null); setUser(profile);
    } catch (problem) {
      if (problem?.status === 401 || problem?.status === 403) { setRefreshBlocked(null); clearSession(); setLoginNotice(ENDED_NOTICE); }
      else setRefreshBlocked({ phase: 'profile', reason: 'retryable', status: problem?.status ?? 0, error: problem?.payload?.error ?? problem?.message ?? 'restore_failed' });
    }
  }, []);

  const retrySession = useCallback(async () => {
    setRetryingSession(true);
    try {
      if (refreshBlocked?.phase === 'profile') { await retryProfile(); return; }
      const outcome = await renewSession();
      if (applyRefreshOutcome(outcome) !== 'active') return;
      setRefreshBlocked(null);
      setSessionExpiresAt(getSessionExpiresAt());
      if (user) {
        refreshScope.activate();
        refreshScope();
        setDataRevision(value => value + 1);
        return;
      }
      await retryProfile();
    } finally { setRetryingSession(false); }
  }, [user, refreshScope, refreshBlocked, retryProfile]);

  const abandonRestore = useCallback(() => {
    clearSession(); setRefreshBlocked(null); setSessionExpiresAt(null); setLoginNotice('');
  }, []);

  // Navigation the human starts is refused while a payment is pending or its outcome is unresolved.
  // The expiry timer and the expired-session handler end the session directly, so an automatic
  // sign-out is never blocked by this lock. An explicit escape (below) releases this shell lock
  // after recording the closing for a fresh verification.
  // Returns whether the module really opened: the mascot chat needs the refusal,
  // so a payment lock is explained in the open chat instead of looking like success.
  const navigate = useCallback(id => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return false;
    setActive(id);
    return true;
  }, []);
  const logoutFromUi = useCallback(() => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    signOut();
  }, [signOut]);

  // R4-001: the operator may always leave. The escape never sends or retries a payment; it only
  // releases the shell lock after an explicit confirmation and warns that the original attempt
  // may still commit. The closing is left requiring a fresh server verification, and the server
  // keeps the single-payment authority.
  const continueNavigating = useCallback(async () => {
    const confirmed = await dialogRef.current?.confirm(
      'O pagamento pode ainda ser concluído pelo servidor. Nenhum novo pagamento será enviado por esta ação. Ao voltar ao fechamento, a situação será recarregada do servidor e o formulário ficará bloqueado até uma nova verificação.',
      'Continuar navegando mesmo assim'
    );
    if (!confirmed) return;
    escapeLockedPayments();
    paymentEscapedRef.current = true;
    setPaymentEscaped(true);
  }, []);
  const signOutAnyway = useCallback(async () => {
    const confirmed = await dialogRef.current?.confirm(
      'O pagamento pode ainda ser concluído pelo servidor. Nenhum novo pagamento será enviado. A exigência de verificação permanece ao sair. Ao entrar novamente, o fechamento será lido do servidor e exigirá uma nova verificação antes de registrar outra baixa.',
      'Sair mesmo assim'
    );
    if (!confirmed) return;
    escapeLockedPayments();
    await logout();
  }, [logout]);

  useEffect(() => {
    setRefreshBlockedHandler(outcome => setRefreshBlocked(outcome));
    setExpiredHandler(outcome => {
      setRefreshBlocked(null); setSessionWarning(null); setExtendOpen(false);
      setPaymentLock(false); refreshScope.deactivate(); resetScope();
      setSessionExpiresAt(null);
      setLoginNotice(outcome?.error === 'session_expired' ? CAP_NOTICE : ENDED_NOTICE);
      setUser(null);
    });
  }, [refreshScope, resetScope]);

  useEffect(() => {
    if (!restoring) return;
    // A capped session is over even if the browser still holds its refresh token: it is never
    // presented to the server as renewable and never kept alive by a reload.
    const deadline = Date.parse(getSessionExpiresAt() ?? '');
    if (Number.isFinite(deadline) && Date.now() >= deadline) {
      clearSession(); setSessionExpiresAt(null); setLoginNotice(CAP_NOTICE); setRestoring(false);
      return;
    }
    let alive = true;
    (async () => {
      const outcome = await renewSession();
      if (!alive) return;
      if (!outcome.ok) {
        if (outcome.reason === 'invalid') { clearSession(); setLoginNotice(ENDED_NOTICE); setRestoring(false); return; }
        if (outcome.error === 'refresh_uncoordinated') { setLoginNotice('Sua sessão salva continua neste navegador, mas renová-la aqui exigiria coordenação entre abas indisponível. Entre novamente para continuar com segurança.'); setRestoring(false); return; }
        setRefreshBlocked(outcome); setRestoring(false); return;
      }
      let restored = null;
      try { restored = await api.me({ retry: false }); }
      catch (problem) {
        if (!alive) return;
        if (problem?.status === 401 || problem?.status === 403) { clearSession(); setLoginNotice(ENDED_NOTICE); setRestoring(false); return; }
        setRefreshBlocked({ phase: 'profile', reason: 'retryable', status: problem?.status ?? 0, error: problem?.payload?.error ?? problem?.message ?? 'restore_failed' });
        setRestoring(false);
        return;
      }
      if (!alive) return;
      if (restored) { setSessionKey(key => key + 1); setSessionExpiresAt(getSessionExpiresAt()); setUser(restored); }
      else setRefreshBlocked({ phase: 'profile', reason: 'retryable', status: 0, error: 'empty_profile' });
      setRestoring(false);
    })();
    return () => { alive = false; };
  }, [restoring]);

  // The stored context is applied (ref first) before the scope read below
  // starts, so its reconciliation keeps the client the operator left selected
  // instead of falling back to the first one. Ids that no longer exist are
  // dropped by that same reconciliation, never imposed.
  const restoredScopeFor = useRef('');
  useEffect(() => {
    const id = accountIdentity(user).id;
    if (!id) { restoredScopeFor.current = ''; return; }
    if (restoredScopeFor.current === id) return;
    restoredScopeFor.current = id;
    let storage = null; try { storage = window.localStorage; } catch { /* this tab only */ }
    const saved = readStoredScope(storage, id);
    if (!saved) return;
    scopeRef.current = { clientId: saved.clientId, contractId: saved.contractId };
    setClientId(saved.clientId); setContractId(saved.contractId);
    if (saved.month) setMonth(saved.month);
  }, [user]);
  useEffect(() => {
    const id = accountIdentity(user).id;
    if (!id || !clientId) return;
    let storage = null; try { storage = window.localStorage; } catch { return; }
    storeScope(storage, id, { clientId, contractId, month });
  }, [user, clientId, contractId, month]);

  useEffect(() => {
    if (!user) return;
    refreshScope.activate();
    refreshScope(true);
    return () => refreshScope.deactivate();
  }, [user, refreshScope]);

  useEffect(() => {
    if (!user || !sessionExpiresAt) { setSessionWarning(null); return; }
    const deadline = Date.parse(sessionExpiresAt);
    if (!Number.isFinite(deadline)) { setSessionWarning(null); return; }
    const publish = () => setSessionWarning({ endsAt: deadline, remainingMs: deadline - Date.now() });
    const remaining = deadline - Date.now();
    if (remaining <= SESSION_WARNING_MS) { publish(); return; }
    const timer = setTimeout(publish, Math.min(remaining - SESSION_WARNING_MS, 2_147_000_000));
    return () => clearTimeout(timer);
  }, [user, sessionExpiresAt]);
  // The minute count has to stay honest while the warning is on screen.
  const warnedUntil = sessionWarning?.endsAt ?? null;
  useEffect(() => {
    if (!warnedUntil) return;
    const timer = setInterval(() => setSessionWarning(current => current ? { ...current, remainingMs: current.endsAt - Date.now() } : null), 60_000);
    return () => clearInterval(timer);
  }, [warnedUntil]);

  useEffect(() => {
    if (!user || !sessionExpiresAt) return;
    const deadline = new Date(sessionExpiresAt).getTime();
    if (!Number.isFinite(deadline)) return;
    const check = () => { if (Date.now() >= deadline) expireAtCap(); };
    const delay = deadline - Date.now();
    if (delay <= 0) { expireAtCap(); return; }
    const timer = setTimeout(check, Math.min(delay + 100, 2_147_000_000));
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [user, sessionExpiresAt, expireAtCap]);

  if (!user || restoring) issueContextRef.current=null;
  if (restoring) return <main className="grid min-h-screen place-items-center p-6"><p role="status" className="inline-message inline-message--info">Restaurando sessão…</p></main>;
  if (!user && refreshBlocked) {
    return <main className="grid min-h-screen place-items-center p-4">
      <div className="panel w-full max-w-sm p-6" role="alert">
        <h1 className="text-base font-semibold">{refreshBlocked.phase === 'profile' ? 'Perfil não carregado' : 'Sessão não confirmada'}</h1>
        <p className="mt-2 text-sm leading-relaxed text-soft">{blockedMessage(refreshBlocked)}</p>
        {refreshBlocked.reason !== 'ambiguous' && <button data-support-explain="global-retry" type="button" className="btn btn-primary mt-4 w-full" disabled={retryingSession} onClick={retrySession}>{retryingSession ? 'Tentando…' : 'Tentar novamente'}</button>}
        <button data-support-explain="global-reauth" type="button" className={refreshBlocked.reason === 'ambiguous' ? 'btn btn-primary mt-4 w-full' : 'mt-3 w-full text-xs text-muted underline'} onClick={abandonRestore}>Entrar novamente</button>
      </div>
    </main>;
  }
  if (!user) {
    if (passwordRecoveryOpen) {
      return <PasswordRecovery
        onBack={() => setPasswordRecoveryOpen(false)}
        onSuccess={(session, remember) => { setPasswordRecoveryOpen(false); refreshScope.deactivate(); resetScope(); storeSession(session, remember); }}
      />;
    }
    return <Login notice={loginNotice} onForgotPassword={() => setPasswordRecoveryOpen(true)} onSuccess={(session, remember) => { refreshScope.deactivate(); resetScope(); storeSession(session, remember); }} />;
  }

  // The two flags stay named for the render: one pending first answer, one failed first answer.
  const scopeLoading = scopeStatus === 'loading';
  const scopeError = scopeStatus === 'error';

  // One context: every module reads and moves the same client and contract.
  const activeScope = { clientId, contractId };
  // Lixeira and Minha conta do not display a contract.
  const footerContract = active === 'trash' || active === 'account' || active === 'support'
    ? null : contracts.find(contract => contract.id === contractId);
  const footerModule = modules.find(module => module.id === active)?.label;
  const footerType = contractTypeLabel(footerContract);
  const footerLabel = footerType === 'Abono' ? 'Abono + visitas' : footerType;
  const applyScope = scope => {
    scopeRef.current = { clientId: scope.clientId, contractId: scope.contractId };
    setClientId(scope.clientId); setContractId(scope.contractId);
    // The month follows the contract: a month left outside the new contract's vigência made
    // Visão geral, Lançamentos and Fechamento open on zeros for a client that has data
    // (Wilkin, 01/01/2027). Callers that navigate to a specific month (Histórico, radar,
    // notificações) set it after selectScope, so their explicit month still wins.
    const followed = monthForContract(monthRef.current, contracts.find(contract => contract.id === scope.contractId));
    if (followed !== monthRef.current) setMonth(followed);
  };
  const setModuleClient = id => applyScope(clientScope(id, contracts));
  const setModuleContract = (id, expectedClient = null) => {
    // A slow create response must not change the user's newer choice of client.
    if (expectedClient !== null && expectedClient !== scopeRef.current.clientId) return;
    const owner = contracts.find(contract => contract.id === id)?.clientId;
    applyScope({ clientId: owner ?? scopeRef.current.clientId, contractId: id });
  };
  const visibleContracts = contracts.filter(contract => !clientId || contract.clientId === clientId);
  const clearDeletedContract = id => {
    if (scopeRef.current.contractId !== id) return;
    scopeRef.current = { ...scopeRef.current, contractId: '' };
    if (refreshScope.isActive()) clearContractOnRefresh.current = true;
    setContractId('');
  };
  const clearDeletedClient = id => {
    if (scopeRef.current.clientId !== id) return;
    scopeRef.current = { clientId: '', contractId: '' };
    setClientId(''); setContractId('');
  };
  // Cross-module navigation and the wizard alta set the same one context the
  // manual selectors move, so wherever the operator lands next is this client.
  const selectScope = (client, contract) => applyScope({ clientId: client, contractId: contract });
  const anchorScope = selectScope;
  const openHistoryClosing = (client, contract, selectedMonth) => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    selectScope(client, contract); setMonth(selectedMonth); navigate('closing');
  };
  const openNotification = item => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    const destination = item.closingId ? 'closing' : 'parameters';
    if (item.clientId || item.contractId) selectScope(item.clientId ?? '', item.contractId ?? '');
    if (item.month) setMonth(item.month);
    navigate(destination);
  };
  const activeVisitScope = JSON.stringify([sessionKey, activeScope.clientId, activeScope.contractId, month]);
  const supportScope = scopeResolved && !scopeError ? {
    clientId: activeScope.clientId, contractId: activeScope.contractId, month,
    entryId: active === 'entries' && supportVisit?.scope === activeVisitScope ? supportVisit.id : undefined
  } : null;
  const setSupportEntry = id => setSupportVisit(current => id ? { id, scope: activeVisitScope } : current?.scope === activeVisitScope ? null : current);
  const supportContext = JSON.stringify([sessionKey,active,activeScope.clientId,activeScope.contractId,month,supportScope?.entryId??'']);
  issueContextRef.current = supportContext;
  const recordSupportIssue = (kind,code) => {
    if (issueContextRef.current!==supportContext || !['pdf','photo'].includes(kind) || (code && !issueMessage(code))) return;
    setSupportIssue(previous => code ? {kind,code,module:active,context:supportContext,at:Date.now()}
      : previous?.context===supportContext&&previous?.kind===kind ? null : previous);
  };
  const openRadarItem = item => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return false;
    if (!contracts.some(contract => contract.id===item.contractId&&contract.clientId===item.clientId)) {
      refreshScope();
      return false;
    }
    if(item.code==='rate_expiring'){
      selectScope(item.clientId,item.contractId);
      navigate('parameters');
    } else openHistoryClosing(item.clientId,item.contractId,item.month);
    return true;
  };
  const shared = { openHistoryClosing, setSupportEntry, recordSupportIssue, clients, contracts, clientId: activeScope.clientId, setClientId: setModuleClient, contractId: activeScope.contractId, setContractId: setModuleContract, selectScope, anchorScope, clearDeletedClient, clearDeletedContract, month, setMonth, visibleContracts, refreshScope, invalidateContractRates: id => refreshScope.invalidateRates?.(id), dataRevision, refreshData, user, onUserChange: setUser, onLogout: logoutFromUi, onSessionRevoked: endLocalSession, openModule: navigate, onPaymentLock: setPaymentLock, overviewBreakdownOpen, setOverviewBreakdownOpen };
  const paymentBlocked = paymentLock && !paymentEscaped;
  // R8-H03: session/payment banners are not modals; they must not unmount or
  // destroy the mascot chat. Only real modals block (hide/inert) it.
  const supportBlocked = Boolean(extendOpen||dialog?.helpOpen||dialog?.appDialogOpen);
  // R8-H02: mascot/local guide/tutorial exist without AI and survive a failed
  // status read; only free mode needs DeepSeek configured+enabled.
  const mascotAvailable = Boolean(supportIdentity);
  const aiAvailable = aiIsAvailable(supportSettings);
  const mascotEnabled = Boolean(supportIdentity && (supportVisibility?.owner === supportIdentity ? supportVisibility.visible : mascotPreference(supportIdentity)));
  const toggleMascot = visible => {
    rememberMascot(supportIdentity,visible);
    setSupportVisibility({owner:supportIdentity,visible});
  };

  return (
    <div className="app-shell flex flex-col" data-support-app>
      <header className="flex items-center justify-between gap-4 border-b border-line-soft bg-header px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon-192.png`} width="32" height="32" alt="" aria-hidden="true" className="rounded-[9px]" />
          <div>
            <p className="text-sm font-semibold tracking-wide">Central Noturna</p>
            <p className="text-xs text-muted">RMA · Painel operacional</p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <NotificationCenter onOpenClosing={openNotification} />
          <button data-support-target="global-account" type="button" className="account-trigger" onClick={() => navigate('account')} aria-label="Abrir minha conta" aria-disabled={paymentBlocked || undefined}>
            <IconUser /><span className="hidden sm:inline">{user.name}</span>
          </button>
          <button type="button" className="btn" data-support-target="global-logout" onClick={logoutFromUi} aria-disabled={paymentBlocked || undefined}>Sair</button>
        </div>
      </header>
      <div className="app-body flex flex-1 flex-col md:flex-row">
        <nav aria-label="Módulos" className="app-nav flex shrink-0 flex-row gap-1 border-b border-line-soft bg-rail p-2 md:w-60 md:flex-col md:border-b-0 md:border-r md:p-3">
          {modules.map(({ id, label, Icon }) => (
            <button key={id} data-support-target={'nav-'+id} type="button" className="rail-link whitespace-nowrap" aria-current={active === id ? 'page' : undefined} aria-disabled={paymentBlocked || undefined} onClick={() => navigate(id)}>
              <Icon /><span>{label}</span>
            </button>
          ))}
          <section aria-label="Resumo do contrato selecionado" className="mt-auto hidden shrink-0 rounded-lg border border-line p-3 text-xs leading-relaxed text-muted md:block">
            {/* R4-H06: the footer names the module whose selection it describes. Reading the shared
                scope here left it showing a contract that no module had open. */}
            <p className="font-semibold text-soft">Contrato selecionado</p>
            <p className="text-xs tracking-wide text-muted">{footerModule?.toLocaleUpperCase('pt-BR') ?? '—'}</p>
            {footerContract ? (
              <><p className="tabular">{footerLabel}</p><p className="tabular">{month ? `${month.slice(5, 7)}/${month.slice(0, 4)}` : month}</p></>
            ) : scopeLoading
              ? <p>Carregando contrato…</p>
              : scopeError
                ? <p>Não foi possível carregar os contratos.</p>
                : <p>Nenhum contrato selecionado neste módulo</p>}
          </section>
        </nav>
        <main className="app-main min-w-0 flex-1 p-4 sm:p-6" data-support-screen={active}>
          {sessionWarning && (
            <div className="session-notice session-notice--warning mb-4" role="status" aria-live="polite">
              <p>Sua sessão termina às {clockLabel(sessionWarning.endsAt)} ({remainingLabel(sessionWarning.remainingMs)}), pelo limite de segurança de 8 horas.</p>
              <p>Entre novamente para abrir uma nova sessão e continuar neste módulo, com o mesmo cliente e contrato selecionados.</p>
              <div className="session-notice-actions">
                <button data-support-explain="global-extend-session" type="button" className="btn text-xs" onClick={() => setExtendOpen(true)}>Continuar por mais 8 horas</button>
              </div>
            </div>
          )}
          {refreshBlocked && (
            <div className="session-notice session-notice--retry mb-4" role="alert">
              <p>{blockedMessage(refreshBlocked)}{refreshBlocked.retryAfter ? ` Aguarde ${refreshBlocked.retryAfter} segundos.` : ''}</p>
              <div className="session-notice-actions">
                {refreshBlocked.reason === 'ambiguous' ? <button data-support-explain="global-reauth" type="button" className="btn text-xs" onClick={() => setExtendOpen(true)}>Entrar novamente</button> : <button data-support-explain="global-retry" type="button" className="btn text-xs" disabled={retryingSession} onClick={retrySession}>{retryingSession ? 'Tentando…' : 'Tentar novamente'}</button>}
              </div>
            </div>
          )}
          {paymentLock && (
            <div className="payment-navigation-notice mb-4 rounded-lg border border-warn-line bg-warn-bg px-4 py-3 inline-message inline-message--warn" role="status">
              <p>Há um pagamento pendente ou não confirmado em um fechamento. Trocar de módulo, abrir a conta e sair ficam bloqueados até concluir, reenviar ou verificar a situação do pagamento.</p>
              {!paymentEscaped ? (
                <>
                  <p className="mt-2">Você pode sair mesmo assim, sem esperar a confirmação. Nenhum novo pagamento será enviado; a tentativa pode ainda ser concluída pelo servidor, que aceita um único pagamento por fechamento. Ao voltar ao fechamento, a situação será recarregada do servidor e o formulário exigirá uma nova verificação.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button data-support-explain="global-payment-continue" type="button" className="btn text-xs" onClick={continueNavigating}>Continuar navegando mesmo assim</button>
                    <button data-support-explain="global-payment-exit" type="button" className="btn text-xs" onClick={signOutAnyway}>Sair mesmo assim</button>
                  </div>
                </>
              ) : (
                <p className="mt-2">Você escolheu continuar com um pagamento pendente ou não confirmado. Nenhum novo pagamento foi enviado; a situação será relida do servidor quando você voltar ao fechamento.</p>
              )}
            </div>
          )}
          {scopeError && <button data-support-target="global-retry-scope" className="btn mb-4" type="button" onClick={() => refreshScope()}>Tentar atualizar clientes e contratos novamente</button>}
          {active === 'support' && <Support key={supportOwner} userId={supportIdentity} preference={mascotEnabled} onToggle={toggleMascot}
            settings={supportSettings} onConfigChanged={acceptSupportSettings} reloadSettings={reloadSupport}
            settingsError={supportStatusError?.owner===supportOwner ? supportStatusError.error : null} />}
          {active !== 'support' && (scopeLoading ? <p className="inline-message inline-message--info" role="status">Carregando clientes e contratos…</p> : scopeResolved ? <>
          {active === 'overview' && <Overview shared={shared} />}
          {active === 'entries' && <Entries shared={shared} />}
          {active === 'equipment' && <Equipment shared={shared} />}
          {active === 'parameters' && <Parameters shared={shared} />}
          {active === 'closing' && <Closing shared={shared} />}
          {active === 'history' && <History shared={shared} />}
          {active === 'trash' && <Trash shared={shared} />}
          {active === 'account' && <Account shared={shared} />}
          </> : null)}
        </main>
      </div>
      {mascotAvailable && mascotEnabled && <SupportMascot key={supportIdentity} userId={supportIdentity} profileName={user.name} module={active} scope={supportScope} context={supportContext} issue={supportIssue?.context===supportContext?supportIssue:null} onUnavailable={reloadSupport} radarGate={radarGate} onOpenRadar={openRadarItem} clients={clients} reminderGate={reminderGate} revision={dataRevision} onOpenClosing={() => { if (supportScope?.contractId) openHistoryClosing(supportScope.clientId, supportScope.contractId, supportScope.month); }} blocked={supportBlocked} onOpenSupport={()=>navigate('support')} onNavigate={navigate} navigationBlocked={paymentBlocked} configEpoch={supportEpoch} aiAvailable={aiAvailable} statusError={Boolean(supportStatusError?.owner===supportOwner && supportStatusError.error)} />}
      {extendOpen && (
        <div className="session-extend-backdrop" role="dialog" aria-modal="true" aria-label="Estender sessão">
          <div className="session-extend">
            <Login
              compact
              notice="Confirme seus dados para abrir uma nova sessão de 8 horas e continuar de onde parou."
              onCancel={() => setExtendOpen(false)}
              onSuccess={(session, remember) => storeSession(session, remember)}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export { hasSession };

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, clearSession, createScopeRefresh, escapeLockedPayments, getSessionExpiresAt, hasSession, reconcileScope, refresh, setExpiredHandler, setSession } from './api.js';
import Login from './modules/Login.jsx';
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
import { useDialog } from './components/DialogProvider.jsx';
import NotificationCenter from './components/NotificationCenter.jsx';

const modules = [
  { id: 'overview', label: 'Visão geral', Icon: IconGrid },
  { id: 'entries', label: 'Lançamentos', Icon: IconClock },
  { id: 'equipment', label: 'Equipamentos', Icon: IconGear },
  { id: 'parameters', label: 'Parâmetros', Icon: IconSlider },
  { id: 'closing', label: 'Fechamento', Icon: IconFile },
  { id: 'history', label: 'Histórico', Icon: IconHistory },
  { id: 'trash', label: 'Lixeira', Icon: IconTrash },
  { id: 'account', label: 'Minha conta', Icon: IconUser }
];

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
  const [scopeError, setScopeError] = useState(false);
  const [scopeLoading, setScopeLoading] = useState(false);
  const [sessionKey, setSessionKey] = useState(0);
  const [sessionExpiresAt, setSessionExpiresAt] = useState(getSessionExpiresAt());
  const [restoring, setRestoring] = useState(hasSession());
  const dialog = useDialog();
  const dialogRef = useRef(dialog);
  dialogRef.current = dialog;
  const clearContractOnRefresh = useRef(false);
  const scopeRef = useRef({ clientId, contractId });
  scopeRef.current = { clientId, contractId };
  paymentLockRef.current = paymentLock;
  paymentEscapedRef.current = paymentEscaped;

  useEffect(() => { if (!paymentLock) setPaymentEscaped(false); }, [paymentLock]);

  const resetScope = useCallback(() => {
    scopeRef.current = { clientId: '', contractId: '' };
    clearContractOnRefresh.current = false;
    setClients([]); setContracts([]); setClientId(''); setContractId(''); setScopeError(false);
  }, []);

  const refreshScope = useMemo(() => createScopeRefresh(
    () => Promise.all([api.clients(), api.contracts()]),
    (_error, initial) => {
      if (initial === true) { clearSession(); setUser(null); return; }
      setClients([]); setContracts([]); setClientId(''); setContractId(''); setScopeError(true);
      dialogRef.current?.notify('Não foi possível atualizar clientes e contratos. A alteração pode ter sido salva; atualize a lista antes de continuar.');
    },
    ([clientList, contractList]) => {
      setClients(clientList);
      setContracts(contractList);
      const selection = reconcileScope(clientList, contractList, scopeRef.current.clientId, scopeRef.current.contractId);
      setClientId(selection.clientId);
      setContractId(clearContractOnRefresh.current && !scopeRef.current.contractId ? '' : selection.contractId);
      clearContractOnRefresh.current = false;
      setScopeError(false);
      setScopeLoading(false);
    }
  ), [sessionKey]);

  const logout = useCallback(async () => {
    setPaymentLock(false);
    refreshScope.deactivate(); resetScope(); setScopeLoading(true);
    try { await api.logout(); } catch { /* session may already be gone */ }
    clearSession();
    setSessionExpiresAt(null);
    setUser(null);
  }, [refreshScope, resetScope]);

  // Navigation the human starts is refused while a payment is pending or its outcome is unresolved.
  // The expiry timer and the expired-session handler call `logout` directly, so an automatic
  // sign-out is never blocked by this lock. An explicit escape (below) releases this shell lock
  // after recording the closing for a fresh verification.
  const navigate = useCallback(id => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    setActive(id);
  }, []);
  const logoutFromUi = useCallback(() => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    logout();
  }, [logout]);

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
    setExpiredHandler(() => { setPaymentLock(false); refreshScope.deactivate(); resetScope(); setUser(null); });
  }, [refreshScope, resetScope]);

  useEffect(() => {
    if (!restoring) return;
    let alive = true;
    refresh()
      .then(ok => ok ? api.me() : null)
      .then(restored => { if (!alive) return; if (restored) { setSessionKey(key => key + 1); setSessionExpiresAt(getSessionExpiresAt()); setUser(restored); } else { clearSession(); } })
      .catch(() => { if (alive) clearSession(); })
      .finally(() => { if (alive) setRestoring(false); });
    return () => { alive = false; };
  }, [restoring]);

  useEffect(() => {
    if (!user) return;
    refreshScope.activate();
    refreshScope(true);
    return () => refreshScope.deactivate();
  }, [user, refreshScope]);

  useEffect(() => {
    if (!user || !sessionExpiresAt) return;
    const deadline = new Date(sessionExpiresAt).getTime();
    if (!Number.isFinite(deadline)) return;
    const check = () => { if (Date.now() >= deadline) logout(); };
    const delay = deadline - Date.now();
    if (delay <= 0) { logout(); return; }
    const timer = setTimeout(check, Math.min(delay + 100, 2_147_000_000));
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { clearTimeout(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [user, sessionExpiresAt, logout]);

  if (restoring) return <main className="grid min-h-screen place-items-center p-6"><p role="status" className="text-sm text-[#9FB3BF]">Restaurando sessão…</p></main>;
  if (!user) {
    return <Login onSuccess={(session, remember) => { refreshScope.deactivate(); resetScope(); setScopeLoading(true); setSessionKey(key => key + 1); const persistence = setSession(session, { remember }); setSessionExpiresAt(session.sessionExpiresAt ?? null); setUser(session.user); if ((remember && (persistence.fallback || !persistence.stored)) || (!remember && !persistence.stored)) dialogRef.current?.notify(remember ? 'Não foi possível lembrar a sessão neste navegador. Ela continuará válida enquanto esta aba permanecer aberta.' : 'A sessão está ativa, mas este navegador não permitiu guardá-la para uma próxima visita.'); }} />;
  }

  const visibleContracts = contracts.filter(contract => !clientId || contract.clientId === clientId);
  const clearDeletedContract = id => {
    if (!refreshScope.isActive() || scopeRef.current.contractId !== id) return;
    scopeRef.current = { ...scopeRef.current, contractId: '' };
    clearContractOnRefresh.current = true;
    setContractId('');
  };
  const clearDeletedClient = id => {
    if (!refreshScope.isActive() || scopeRef.current.clientId !== id) return;
    scopeRef.current = { clientId: '', contractId: '' };
    setClientId(''); setContractId('');
  };
  const selectScope = (client, contract) => {
    scopeRef.current = { clientId: client, contractId: contract };
    setClientId(client); setContractId(contract);
  };
  const openHistoryClosing = (client, contract, selectedMonth) => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    selectScope(client, contract); setMonth(selectedMonth); navigate('closing');
  };
  const openNotification = item => {
    if (paymentLockRef.current && !paymentEscapedRef.current) return;
    if (item.clientId || item.contractId) selectScope(item.clientId ?? '', item.contractId ?? '');
    if (item.month) setMonth(item.month);
    navigate(item.closingId ? 'closing' : 'parameters');
  };
  const shared = { openHistoryClosing, clients, contracts, clientId, setClientId, contractId, setContractId, selectScope, clearDeletedClient, clearDeletedContract, month, setMonth, visibleContracts, refreshScope, dataRevision, refreshData, user, onUserChange: setUser, onLogout: logoutFromUi, openModule: navigate, onPaymentLock: setPaymentLock };
  const paymentBlocked = paymentLock && !paymentEscaped;

  return (
    <div className="flex h-full min-h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-[#1E3D4B] bg-[color:var(--color-header)] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}favicon-192.png`} width="32" height="32" alt="" aria-hidden="true" className="rounded-[9px]" />
          <div>
            <p className="text-sm font-semibold tracking-wide">Central Noturna</p>
            <p className="text-[11px] text-[#9FB3BF]">RMA · Painel operacional</p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <NotificationCenter onOpenClosing={openNotification} />
          <button type="button" className="account-trigger" onClick={() => navigate('account')} aria-label="Abrir minha conta" aria-disabled={paymentBlocked || undefined}>
            <IconUser /><span className="hidden sm:inline">{user.name}</span>
          </button>
          <button type="button" className="btn" onClick={logoutFromUi} aria-disabled={paymentBlocked || undefined}>Sair</button>
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <nav aria-label="Módulos" className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[#1E3D4B] bg-[color:var(--color-rail)] p-2 md:w-60 md:flex-col md:border-b-0 md:border-r md:p-3">
          {modules.map(({ id, label, Icon }) => (
            <button key={id} type="button" className="rail-link whitespace-nowrap" aria-current={active === id ? 'page' : undefined} aria-disabled={paymentBlocked || undefined} onClick={() => navigate(id)}>
              <Icon /><span>{label}</span>
            </button>
          ))}
          <div className="mt-auto hidden rounded-lg border border-[#274755] p-3 text-[11px] leading-relaxed text-[#9FB3BF] md:block">
            <p className="font-semibold text-[#CFE0E9]">Contrato ativo</p>
            {contracts.some(contract => contract.id === contractId) ? (
              <><p className="tabular">{contractTypeLabel(contracts.find(contract => contract.id === contractId))}{contracts.find(contract => contract.id === contractId)?.contractType !== 'FIXED_MONTHLY' && contracts.find(contract => contract.id === contractId)?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? ' + visitas' : ''}</p><p className="tabular">{month}</p></>
            ) : <p>Nenhum contrato cadastrado</p>}
          </div>
        </nav>
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          {paymentLock && (
            <div className="payment-navigation-notice mb-4 rounded-lg border border-[#7A5A2A] bg-[#221A12] px-4 py-3 text-xs leading-relaxed text-[#F5C68B]" role="status">
              <p>Há um pagamento pendente ou não confirmado em um fechamento. Trocar de módulo, abrir a conta e sair ficam bloqueados até concluir, reenviar ou verificar a situação do pagamento.</p>
              {!paymentEscaped ? (
                <>
                  <p className="mt-2">Você pode sair mesmo assim, sem esperar a confirmação. Nenhum novo pagamento será enviado; a tentativa pode ainda ser concluída pelo servidor, que aceita um único pagamento por fechamento. Ao voltar ao fechamento, a situação será recarregada do servidor e o formulário exigirá uma nova verificação.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="btn text-xs" onClick={continueNavigating}>Continuar navegando mesmo assim</button>
                    <button type="button" className="btn text-xs" onClick={signOutAnyway}>Sair mesmo assim</button>
                  </div>
                </>
              ) : (
                <p className="mt-2">Você escolheu continuar com um pagamento pendente ou não confirmado. Nenhum novo pagamento foi enviado; a situação será relida do servidor quando você voltar ao fechamento.</p>
              )}
            </div>
          )}
          {scopeError && <button className="btn mb-4" type="button" onClick={() => refreshScope()}>Tentar atualizar clientes e contratos novamente</button>}
          {scopeLoading ? <p role="status">Carregando clientes e contratos…</p> : <>
          {active === 'overview' && <Overview shared={shared} />}
          {active === 'entries' && <Entries shared={shared} />}
          {active === 'equipment' && <Equipment shared={shared} />}
          {active === 'parameters' && <Parameters shared={shared} />}
          {active === 'closing' && <Closing shared={shared} />}
          {active === 'history' && <History shared={shared} />}
          {active === 'trash' && <Trash shared={shared} />}
          {active === 'account' && <Account shared={shared} />}
          </>}
        </main>
      </div>
    </div>
  );
}

export { hasSession };

import { useCallback, useEffect, useState } from 'react';
import { api, clearSession, hasSession, setExpiredHandler, setSession } from './api.js';
import Login from './modules/Login.jsx';
import Overview from './modules/Overview.jsx';
import Entries from './modules/Entries.jsx';
import Equipment from './modules/Equipment.jsx';
import Parameters from './modules/Parameters.jsx';
import Closing from './modules/Closing.jsx';
import { currentMonth } from './format.js';

const modules = [
  { id: 'overview', label: 'Visão geral', Icon: IconGrid },
  { id: 'entries', label: 'Lançamentos', Icon: IconClock },
  { id: 'equipment', label: 'Equipamentos', Icon: IconGear },
  { id: 'parameters', label: 'Parâmetros', Icon: IconSlider },
  { id: 'closing', label: 'Fechamento', Icon: IconFile }
];

function IconGrid() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><rect x="2" y="2" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="10" y="2" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="2" y="10" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /><rect x="10" y="10" width="6" height="6" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconClock() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="6.5" stroke="currentColor" strokeWidth="1.5" /><path d="M9 5v4.2l2.6 1.6" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconGear() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><circle cx="9" cy="9" r="3" stroke="currentColor" strokeWidth="1.5" /><path d="M9 1.8v2.1M9 14.1v2.1M1.8 9h2.1M14.1 9h2.1M3.9 3.9l1.5 1.5M12.6 12.6l1.5 1.5M14.1 3.9l-1.5 1.5M5.4 12.6l-1.5 1.5" stroke="currentColor" strokeWidth="1.5" /></svg>; }
function IconSlider() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M2 5h14M2 9h14M2 13h14" stroke="currentColor" strokeWidth="1.5" /><circle cx="6" cy="5" r="1.8" fill="currentColor" /><circle cx="12" cy="9" r="1.8" fill="currentColor" /><circle cx="8" cy="13" r="1.8" fill="currentColor" /></svg>; }
function IconFile() { return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4 2h6l4 4v10H4z" stroke="currentColor" strokeWidth="1.5" /><path d="M10 2v4h4M6.5 11h5M6.5 13.5h3" stroke="currentColor" strokeWidth="1.5" /></svg>; }

export default function App() {
  const [user, setUser] = useState(null);
  const [active, setActive] = useState('overview');
  const [clientId, setClientId] = useState('');
  const [contractId, setContractId] = useState('');
  const [month, setMonth] = useState(currentMonth());
  const [clients, setClients] = useState([]);
  const [contracts, setContracts] = useState([]);

  const logout = useCallback(async () => {
    try { await api.logout(); } catch { /* session may already be gone */ }
    clearSession();
    setUser(null);
  }, []);

  useEffect(() => { setExpiredHandler(() => setUser(null)); }, []);

  const loadScope = useCallback(async () => {
    const [clientList, contractList] = await Promise.all([api.clients(), api.contracts()]);
    setClients(clientList);
    setContracts(contractList);
    setClientId(previous => previous || clientList[0]?.id || '');
    setContractId(previous => previous || contractList[0]?.id || '');
  }, []);

  useEffect(() => {
    if (!user) return;
    loadScope().catch(() => { clearSession(); setUser(null); });
  }, [user, loadScope]);

  const refreshScope = useCallback(() => loadScope().catch(() => {}), [loadScope]);

  if (!user) {
    return <Login onSuccess={session => { setSession(session); setUser(session.user); }} />;
  }

  const visibleContracts = contracts.filter(contract => !clientId || contract.clientId === clientId);
  const shared = { clients, contracts, clientId, setClientId, contractId, setContractId, month, setMonth, visibleContracts, refreshScope, user };

  return (
    <div className="flex h-full min-h-screen flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-[#1E3D4B] bg-[color:var(--color-header)] px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <svg width="30" height="30" viewBox="0 0 30 30" fill="none" aria-hidden="true"><rect x="1" y="1" width="28" height="28" rx="7" stroke="#E86F1A" strokeWidth="1.5" /><path d="M9 21V10h5.5a4 4 0 0 1 0 8H11" stroke="#E6EEF3" strokeWidth="1.8" /><circle cx="20.5" cy="20.5" r="2.5" fill="#E86F1A" /></svg>
          <div>
            <p className="text-sm font-semibold tracking-wide">Central Noturna</p>
            <p className="text-[11px] uppercase tracking-[0.14em] text-[#9FB3BF]">RMA · Painel operacional</p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="hidden text-[#9FB3BF] sm:inline">{user.name}</span>
          <button type="button" className="btn" onClick={logout}>Sair</button>
        </div>
      </header>
      <div className="flex flex-1 flex-col md:flex-row">
        <nav aria-label="Módulos" className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[#1E3D4B] bg-[color:var(--color-rail)] p-2 md:w-60 md:flex-col md:border-b-0 md:border-r md:p-3">
          {modules.map(({ id, label, Icon }) => (
            <button key={id} type="button" className="rail-link whitespace-nowrap" aria-current={active === id ? 'page' : undefined} onClick={() => setActive(id)}>
              <Icon /><span>{label}</span>
            </button>
          ))}
          <div className="mt-auto hidden rounded-lg border border-[#274755] p-3 text-[11px] leading-relaxed text-[#9FB3BF] md:block">
            <p className="font-semibold text-[#CFE0E9]">Contrato ativo</p>
            <p className="tabular">{contracts.find(contract => contract.id === contractId)?.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono + visitas' : 'Por hora'}</p>
            <p className="tabular">{month}</p>
          </div>
        </nav>
        <main className="min-w-0 flex-1 p-4 sm:p-6">
          {active === 'overview' && <Overview shared={shared} />}
          {active === 'entries' && <Entries shared={shared} />}
          {active === 'equipment' && <Equipment shared={shared} />}
          {active === 'parameters' && <Parameters shared={shared} />}
          {active === 'closing' && <Closing shared={shared} />}
        </main>
      </div>
    </div>
  );
}

export { hasSession };

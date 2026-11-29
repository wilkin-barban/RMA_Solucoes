import { useEffect, useRef, useState } from 'react';
import { api, completeScopeMutation, createLatestRequest, createLifetimeGuard, parameterError, validateRate } from '../api.js';
import { brl, dateBR } from '../format.js';
import { Loading, ErrorBox, Empty } from '../components/State.jsx';

export default function Parameters({ shared }) {
  const { clients, clientId, contractId, contracts, refreshScope } = shared;
  const [rateResult, setRateResult] = useState(null);
  const lifetime = useRef(null);
  if (!lifetime.current) lifetime.current = createLifetimeGuard();
  useEffect(() => {
    lifetime.current.activate();
    return () => lifetime.current.deactivate();
  }, []);
  const latestReload = useRef(null);
  const currentContract = useRef(contractId);
  currentContract.current = contractId;
  if (!latestReload.current) latestReload.current = createLatestRequest();
  const rates = rateResult?.contractId === contractId ? rateResult.items : null;
  const [holidays, setHolidays] = useState(null);
  const [error, setError] = useState('');
  const [clientName, setClientName] = useState('');
  const [editingClient, setEditingClient] = useState(null);
  const [savingClient, setSavingClient] = useState(false);
  const [holiday, setHoliday] = useState({ date: '', name: '', scope: 'national' });
  const [rate, setRate] = useState({ effectiveFrom: new Date().toISOString().slice(0, 10), normalStart: '08:00', normalEnd: '18:00', extraEnd: '22:00', normal: '200', extra: '286', special: '330' });
  const [newContract, setNewContract] = useState({ mode: 'HOURLY_FROM_FIRST_VISIT', includedVisits: '0', retainer: '0' });

  const reload = () => {
    const contractId = currentContract.current;
    setError('');
    setRateResult(null);
    return latestReload.current(Promise.all([contractId ? api.rates(contractId) : Promise.resolve([]), api.holidays()]), ([rateList, holidayList]) => {
      setRateResult({ contractId, items: rateList }); setHolidays(holidayList);
    }, problem => setError(parameterError(problem)));
  };
  useEffect(() => {
    reload();
    return () => latestReload.current.invalidate();
  }, [contractId]);

  async function addClient(event) {
    event.preventDefault();
    try { await api.createClient(clientName); await completeScopeMutation(lifetime.current, () => { setClientName(''); reload(); }, refreshScope); } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
  }
  async function saveClient(event) {
    event.preventDefault();
    const name = editingClient.name.trim();
    if (!name) { setError('Informe o nome do cliente.'); return; }
    setSavingClient(true);
    try {
      await api.updateClient(editingClient.id, name);
      await completeScopeMutation(lifetime.current, () => { setEditingClient(null); reload(); }, refreshScope);
    } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
    finally { lifetime.current.run(() => setSavingClient(false)); }
  }
  async function deleteClient(client) {
    if (!window.confirm(`Excluir o cliente ${client.name}?`)) return;
    setSavingClient(true);
    try {
      await api.deleteClient(client.id);
      await completeScopeMutation(lifetime.current, () => {
        if (editingClient?.id === client.id) setEditingClient(null);
        reload();
      }, refreshScope);
    } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
    finally { lifetime.current.run(() => setSavingClient(false)); }
  }
  async function addHoliday(event) {
    event.preventDefault();
    try { await api.createHoliday(holiday); lifetime.current.run(() => { setHoliday({ date: '', name: '', scope: 'national' }); reload(); }); } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
  }
  async function addContract(event) {
    event.preventDefault();
    if (!clientId) { setError('Selecione um cliente antes de criar um contrato.'); return; }
    try {
      await api.createContract({
        clientId, billingMode: newContract.mode,
        includedVisits: newContract.mode === 'RETAINER_WITH_INCLUDED_VISITS' ? Number(newContract.includedVisits) : 0,
        retainerFeeCents: newContract.mode === 'RETAINER_WITH_INCLUDED_VISITS' ? Math.round(Number(newContract.retainer) * 100) : 0
      });
      await completeScopeMutation(lifetime.current, reload, refreshScope);
    } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
  }
  async function addRate(event) {
    event.preventDefault();
    if (!contractId || !contracts.some(item => item.id === contractId && item.clientId === clientId)) { setError('Selecione um contrato antes de cadastrar uma vigência.'); return; }
    const validationError = validateRate(rate);
    if (validationError) { setError(validationError); return; }
    try {
      await api.createRate(contractId, {
        effectiveFrom: rate.effectiveFrom, effectiveTo: null,
        normalStart: rate.normalStart, normalEnd: rate.normalEnd, extraEnd: rate.extraEnd,
        normalRateCents: Math.round(Number(rate.normal) * 100), extraRateCents: Math.round(Number(rate.extra) * 100), specialRateCents: Math.round(Number(rate.special) * 100)
      });
      lifetime.current.run(() => reload());
    } catch (problem) { lifetime.current.run(() => setError(parameterError(problem))); }
  }

  return (
    <section aria-labelledby="parameters-title">
      <div className="module-head"><h1 id="parameters-title">Parâmetros &amp; clientes</h1><span>{`${clients.length} clientes`}</span></div>
      {error && <ErrorBox message={error} />}
      {!holidays && !error && <Loading />}
      <div className="grid gap-4 xl:grid-cols-2">
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold">Clientes</h2>
          <ul className="mb-3 space-y-1 text-sm">{clients?.map(client => <li key={client.id} className="border-b border-[#1D3A47] py-2">
            {editingClient?.id === client.id ? <form onSubmit={saveClient} className="flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-xs text-[#9FB3BF]">Nome do cliente<input className="field mt-1" required maxLength={200} value={editingClient.name} onChange={event => setEditingClient({ ...editingClient, name: event.target.value })} /></label>
              <button className="btn btn-primary" type="submit" disabled={savingClient}>Salvar</button>
              <button className="btn" type="button" disabled={savingClient} onClick={() => setEditingClient(null)}>Cancelar</button>
            </form> : <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1 break-words">{client.name} {client.id === clientId && <span className="text-[11px] text-[#8ED9B6]">selecionado</span>}</span>
              <button className="btn" type="button" disabled={savingClient} aria-label={`Editar ${client.name}`} onClick={() => { setError(''); setEditingClient({ id: client.id, name: client.name }); }}>Editar</button>
              <button className="btn" type="button" disabled={savingClient} aria-label={`Excluir ${client.name}`} onClick={() => deleteClient(client)}>Excluir</button>
            </div>}
          </li>)}{clients?.length === 0 && <li><Empty>Nenhum cliente.</Empty></li>}</ul>
          <form onSubmit={addClient} className="flex items-end gap-2">
            <label className="flex-1 text-xs text-[#9FB3BF]" htmlFor="client-name">Nome do cliente<input id="client-name" className="field mt-1" required maxLength={200} value={clientName} onChange={event => setClientName(event.target.value)} /></label>
            <button className="btn btn-primary" type="submit">Adicionar</button>
          </form>
          <h2 className="mb-2 mt-5 text-sm font-semibold">Contratos</h2>
          <ul className="mb-3 space-y-1 text-sm">{contracts.filter(contract => contract.clientId === clientId).map(contract => <li key={contract.id} className="flex justify-between gap-2 border-b border-[#1D3A47] py-1"><span>{contract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? `Abono · ${contract.includedVisits} visitas` : 'Por hora'}</span><span className="tabular text-[11px] text-[#9FB3BF]">{contract.id.slice(0, 8)}</span></li>)}{contracts.filter(contract => contract.clientId === clientId).length === 0 && <li><Empty>Nenhum contrato para este cliente.</Empty></li>}</ul>
          <form onSubmit={addContract} className="grid items-end gap-2 sm:grid-cols-2">
            <label className="text-xs text-[#9FB3BF]">Modalidade<select className="field mt-1" value={newContract.mode} onChange={event => setNewContract({ ...newContract, mode: event.target.value })}><option value="HOURLY_FROM_FIRST_VISIT">Por hora desde a primeira visita</option><option value="RETAINER_WITH_INCLUDED_VISITS">Abono com visitas incluídas</option></select></label>
            {newContract.mode === 'RETAINER_WITH_INCLUDED_VISITS' && <>
              <label className="text-xs text-[#9FB3BF]">Visitas incluídas<input className="field mt-1 tabular" type="number" min="0" step="1" value={newContract.includedVisits} onChange={event => setNewContract({ ...newContract, includedVisits: event.target.value })} /></label>
              <label className="text-xs text-[#9FB3BF]">Abono mensal (R$)<input className="field mt-1 tabular" type="number" min="0" step="0.01" value={newContract.retainer} onChange={event => setNewContract({ ...newContract, retainer: event.target.value })} /></label>
            </>}
            <button className="btn btn-primary" type="submit" disabled={!clientId}>Criar contrato</button>
          </form>
        </div>
        <div className="panel p-4">
          <h2 className="mb-3 text-sm font-semibold">Feriados</h2>
          <ul className="mb-3 max-h-48 space-y-1 overflow-y-auto text-sm">{holidays?.map(item => <li key={item.date} className="flex justify-between gap-2 border-b border-[#1D3A47] py-1"><span className="tabular">{dateBR(item.date)}</span><span className="text-[#9FB3BF]">{item.name}</span></li>)}{holidays?.length === 0 && <li><Empty>Nenhum feriado.</Empty></li>}</ul>
          <form onSubmit={addHoliday} className="grid items-end gap-2 sm:grid-cols-2">
            <label className="text-xs text-[#9FB3BF]">Data<input className="field mt-1" type="date" required value={holiday.date} onChange={event => setHoliday({ ...holiday, date: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]" htmlFor="holiday-name">Nome do feriado<input id="holiday-name" className="field mt-1" required maxLength={200} value={holiday.name} onChange={event => setHoliday({ ...holiday, name: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Abrangência<select className="field mt-1" value={holiday.scope} onChange={event => setHoliday({ ...holiday, scope: event.target.value })}><option value="national">Nacional</option><option value="state">Paraná</option><option value="municipal">Curitiba</option></select></label>
            <button className="btn btn-primary" type="submit">Registrar</button>
          </form>
        </div>
        <div className="panel min-w-0 p-4 xl:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Histórico de tarifas por vigência</h2>
          <p className="mb-3 text-xs text-[#99B3BF]">Cada vigência vale a partir da data «Vigente desde» até você cadastrar uma nova — não é necessário lançar uma por dia. Uma nova vigência nunca altera meses já fechados.</p>
          <div className="overflow-x-auto" role="region" aria-label="Histórico de tarifas por vigência" tabIndex={0}>
            <table className="table">
              <thead><tr><th>Desde</th><th>Até</th><th className="num">Normal</th><th className="num">Extra</th><th className="num">Especial</th><th>Faixas</th></tr></thead>
              <tbody>{!rates && <tr><td colSpan={6}>{error ? 'Não foi possível carregar as vigências.' : 'Carregando vigências…'}</td></tr>}{rates?.map(item => <tr key={item.id}><td className="tabular">{dateBR(item.effectiveFrom)}</td><td className="tabular">{item.effectiveTo ? dateBR(item.effectiveTo) : '—'}</td><td className="num">{brl(item.normalRateCents)}</td><td className="num">{brl(item.extraRateCents)}</td><td className="num">{brl(item.specialRateCents)}</td><td className="tabular text-[#9FB3BF]">{item.normalStart}–{item.normalEnd} · {item.extraEnd}</td></tr>)}{rates?.length === 0 && <tr><td colSpan={6}><Empty>Nenhuma vigência.</Empty></td></tr>}</tbody>
            </table>
          </div>
          <form onSubmit={addRate} className="mt-4 grid items-end gap-2 sm:grid-cols-4">
            <label className="text-xs text-[#9FB3BF]">Vigente desde<input className="field mt-1" type="date" required value={rate.effectiveFrom} onChange={event => setRate({ ...rate, effectiveFrom: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Normal (R$/h)<input className="field mt-1 tabular" type="number" min="0" step="0.01" required value={rate.normal} onChange={event => setRate({ ...rate, normal: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Extra (R$/h)<input className="field mt-1 tabular" type="number" min="0" step="0.01" required value={rate.extra} onChange={event => setRate({ ...rate, extra: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Especial (R$/h)<input className="field mt-1 tabular" type="number" min="0" step="0.01" required value={rate.special} onChange={event => setRate({ ...rate, special: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Início normal<input className="field mt-1" type="time" required value={rate.normalStart} onChange={event => setRate({ ...rate, normalStart: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Fim normal<input className="field mt-1" type="time" required value={rate.normalEnd} onChange={event => setRate({ ...rate, normalEnd: event.target.value })} /></label>
            <label className="text-xs text-[#9FB3BF]">Fim extra<input className="field mt-1" type="time" required value={rate.extraEnd} onChange={event => setRate({ ...rate, extraEnd: event.target.value })} /></label>
            <button className="btn btn-primary" type="submit" disabled={!contractId || !contracts.some(item => item.id === contractId && item.clientId === clientId)}>Nova vigência</button>
          </form>
        </div>
      </div>
    </section>
  );
}

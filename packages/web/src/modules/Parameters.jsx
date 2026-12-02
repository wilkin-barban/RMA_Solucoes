import { useRef, useState } from 'react';
import { api, completeScopeMutation, deleteContractAndClearSelection, parameterError, validCnpj, validateRate } from '../api.js';
import { dateBR } from '../format.js';
import { Loading } from '../components/State.jsx';
import { useDialog } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import ChainBanner from './parameters/ChainBanner.jsx';
import ClientPanel from './parameters/ClientPanel.jsx';
import ContractPanel from './parameters/ContractPanel.jsx';
import RatesPanel from './parameters/RatesPanel.jsx';
import HolidaysPanel from './parameters/HolidaysPanel.jsx';
import useParametersData from './parameters/useParametersData.js';
import {
  blankContract, blankHoliday, blankRate,
  contractDraft, contractPayload, newRatePayload, rateDraft, ratePayload
} from './parameters/forms.js';

export default function Parameters({ shared }) {
  const { clients, clientId, setClientId, contractId, setContractId, contracts, refreshScope } = shared;
  const { rates, holidays, error, setError, reload, lifetime } = useParametersData(contractId);
  const dialog = useDialog();

  const [clientName, setClientName] = useState('');
  const [clientCnpj, setClientCnpj] = useState('');
  const [creatingClient, setCreatingClient] = useState(false);
  const clientCreationInFlight = useRef(false);
  const [editingClient, setEditingClient] = useState(null);
  const [savingClient, setSavingClient] = useState(false);
  const [editingContract, setEditingContract] = useState(null);
  const [savingContract, setSavingContract] = useState(false);
  const [newContract, setNewContract] = useState(blankContract);
  const [editingRate, setEditingRate] = useState(null);
  const [savingRate, setSavingRate] = useState(false);
  const [rate, setRate] = useState(blankRate);
  const [holiday, setHoliday] = useState(blankHoliday);

  const activeClient = clients?.find(client => client.id === clientId) ?? null;
  const clientContracts = contracts?.filter(contract => contract.clientId === clientId) ?? [];
  const activeContract = clientContracts.find(contract => contract.id === contractId) ?? null;
  const canCreateRate = Boolean(contractId) && contracts.some(item => item.id === contractId && item.clientId === clientId);

  const scopeChanged = async (localUpdate, call, errorHint = '') => {
    try {
      await call();
      await completeScopeMutation(lifetime.current, localUpdate, refreshScope);
    } catch (problem) {
      lifetime.current.run(() => setError(`${parameterError(problem)}${errorHint}`));
    }
  };
  const runLocally = (call, localUpdate) => call()
    .then(() => lifetime.current.run(localUpdate))
    .catch(problem => lifetime.current.run(() => setError(parameterError(problem))));

  function selectClient(id) {
    setClientId?.(id);
    const next = contracts.find(contract => contract.clientId === id);
    setContractId?.(next?.id ?? '');
  }

  const createClient = event => {
    event.preventDefault();
    if (clientCreationInFlight.current) return;
    clientCreationInFlight.current = true;
    setCreatingClient(true);
    return scopeChanged(() => { setClientName(''); setClientCnpj(''); reload(); }, () => api.createClient(clientName.trim(), clientCnpj.trim()), ' Confira o nome e o CNPJ. Se a conexão falhou, verifique a lista antes de tentar novamente.')
      .finally(() => { clientCreationInFlight.current = false; lifetime.current.run(() => setCreatingClient(false)); });
  };

  const saveClient = event => {
    event.preventDefault();
    if (!editingClient) return;
    const name = editingClient.name.trim();
    if (!name) { setError('Informe o nome do cliente.'); return; }
    const stored = clients?.find(client => client.id === editingClient.id);
    const cnpj = (editingClient.cnpj ?? '').trim();
    if (!cnpj && stored?.cnpj) {
      setError('Este cliente já possui CNPJ cadastrado. Para salvar, informe o CNPJ novamente ou cancele a edição; não é possível apagar o CNPJ por este formulário.');
      return;
    }
    if (cnpj && !validCnpj(cnpj)) {
      setError('Informe um CNPJ válido no formato 00.000.000/0000-00, com 14 dígitos e dígitos verificadores corretos.');
      return;
    }
    setSavingClient(true);
    return scopeChanged(() => { setEditingClient(null); reload(); }, () => api.updateClient(editingClient.id, name, cnpj || undefined))
      .finally(() => lifetime.current.run(() => setSavingClient(false)));
  };

  const deleteClient = async client => {
    if (!await dialog.confirm(`Mover o cliente ${client.name} para a lixeira? Ele poderá ser restaurado.`, 'Mover para a lixeira')) return;
    setSavingClient(true);
    return scopeChanged(
      () => { if (editingClient?.id === client.id) setEditingClient(null); reload(); },
      async () => { await api.deleteClient(client.id); shared.clearDeletedClient(client.id); }
    ).finally(() => lifetime.current.run(() => setSavingClient(false)));
  };

  const createContract = event => {
    event.preventDefault();
    if (!clientId) { setError('Selecione um cliente antes de criar um contrato.'); return; }
    return scopeChanged(reload, () => api.createContract({ clientId, ...contractPayload(newContract) }));
  };

  const saveContract = event => {
    event.preventDefault();
    if (!editingContract) return;
    setSavingContract(true);
    return scopeChanged(
      () => { setEditingContract(null); reload(); },
      () => api.updateContract(editingContract.id, contractPayload(editingContract))
    ).finally(() => lifetime.current.run(() => setSavingContract(false)));
  };

  const deleteContract = async contract => {
    if (!await dialog.confirm('Mover este contrato para a lixeira? Suas vigências serão preservadas e poderão ser restauradas.', 'Mover para a lixeira')) return;
    setSavingContract(true);
    return scopeChanged(
      () => { if (editingContract?.id === contract.id) setEditingContract(null); reload(); },
      () => deleteContractAndClearSelection(contract.id, api.deleteContract, shared.clearDeletedContract)
    ).finally(() => lifetime.current.run(() => setSavingContract(false)));
  };

  const createRate = event => {
    event.preventDefault();
    if (!canCreateRate) { setError('Selecione um contrato antes de cadastrar uma vigência.'); return; }
    const validationError = validateRate(rate);
    if (validationError) { setError(validationError); return; }
    return runLocally(() => api.createRate(contractId, newRatePayload(rate)), reload);
  };

  const saveRate = event => {
    event.preventDefault();
    if (!editingRate || !contractId) return;
    const validationError = validateRate(editingRate);
    if (validationError) { setError(validationError); return; }
    setSavingRate(true);
    return runLocally(
      () => api.updateRate(contractId, editingRate.id, ratePayload(editingRate, editingRate.effectiveTo || null)),
      () => { setEditingRate(null); reload(); }
    ).finally(() => lifetime.current.run(() => setSavingRate(false)));
  };

  const deleteRate = async item => {
    if (!contractId || !await dialog.confirm(`Excluir a vigência com início em ${dateBR(item.effectiveFrom)}?`)) return;
    return runLocally(() => api.deleteRate(contractId, item.id), reload);
  };

  const createHoliday = event => {
    event.preventDefault();
    return runLocally(() => api.createHoliday(holiday), () => { setHoliday(blankHoliday()); reload(); });
  };

  const deleteHoliday = async item => {
    if (!await dialog.confirm(`Excluir o feriado ${item.name} (${dateBR(item.date)})?`)) return;
    return runLocally(() => api.deleteHoliday(item.date), reload);
  };

  return (
    <section aria-labelledby="parameters-title">
      <div className="module-head">
        <h1 id="parameters-title">Parâmetros &amp; clientes</h1>
        <div className="flex items-center gap-3">
          <span>{`${clients?.length ?? 0} clientes`}</span>
          <HelpButton moduleId="parameters" />
        </div>
      </div>

      <ChainBanner activeClient={activeClient} activeContract={activeContract} rates={rates} />

      {!holidays && !error && <Loading />}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <ClientPanel
          clients={clients}
          clientId={clientId}
          editing={editingClient}
          saving={savingClient}
          creating={creatingClient}
          newName={clientName}
          newCnpj={clientCnpj}
          onSelect={selectClient}
          onStartEdit={client => { setError(''); setEditingClient({ id: client.id, name: client.name, cnpj: client.cnpj ?? '' }); }}
          onChangeName={name => setEditingClient({ ...editingClient, name })}
          onChangeCnpj={cnpj => setEditingClient({ ...editingClient, cnpj })}
          onSave={saveClient}
          onCancelEdit={() => setEditingClient(null)}
          onDelete={deleteClient}
          onNewNameChange={setClientName}
          onNewCnpjChange={setClientCnpj}
          onCreate={createClient}
        />

        <ContractPanel
          activeClient={activeClient}
          clientId={clientId}
          clientContracts={clientContracts}
          contractId={contractId}
          editing={editingContract}
          saving={savingContract}
          newContract={newContract}
          onActivate={id => setContractId?.(id)}
          onDelete={deleteContract}
          onStartEdit={contract => { setError(''); setEditingContract(contractDraft(contract)); }}
          onChangeEditing={(key, value) => setEditingContract({ ...editingContract, [key]: value })}
          onSave={saveContract}
          onCancelEdit={() => setEditingContract(null)}
          onChangeNew={(key, value) => setNewContract({ ...newContract, [key]: value })}
          onCreate={createContract}
        />

        <RatesPanel
          rates={rates}
          error={error}
          activeContract={activeContract}
          editing={editingRate}
          saving={savingRate}
          newRate={rate}
          canCreate={canCreateRate}
          onStartEdit={item => { setError(''); setEditingRate(rateDraft(item)); }}
          onChangeEditing={(key, value) => setEditingRate({ ...editingRate, [key]: value })}
          onSave={saveRate}
          onCancelEdit={() => setEditingRate(null)}
          onDelete={deleteRate}
          onChangeNew={(key, value) => setRate({ ...rate, [key]: value })}
          onCreate={createRate}
        />

        <HolidaysPanel
          holidays={holidays}
          holiday={holiday}
          onChange={(key, value) => setHoliday({ ...holiday, [key]: value })}
          onCreate={createHoliday}
          onDelete={deleteHoliday}
        />
      </div>
    </section>
  );
}

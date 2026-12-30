import { useEffect, useRef, useState } from 'react';
import { api, completeScopeMutation, deleteContractAndClearSelection, holidayError, parameterError, validCnpj, validateRate } from '../api.js';
import { dateBR } from '../format.js';
import { Loading } from '../components/State.jsx';
import { useDialog } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import ChainBanner from './parameters/ChainBanner.jsx';
import ContractDetail from './parameters/ContractDetail.jsx';
import MasterDetail from './parameters/MasterDetail.jsx';
import ClientPanel from './parameters/ClientPanel.jsx';
import ClientCreateDialog from './parameters/ClientCreateDialog.jsx';
import ContractPanel from './parameters/ContractPanel.jsx';
import ClientAccumulated from './parameters/ClientAccumulated.jsx';
import RatesPanel from './parameters/RatesPanel.jsx';
import HolidaysPanel from './parameters/HolidaysPanel.jsx';
import useParametersData from './parameters/useParametersData.js';
import {
  blankContract, blankHoliday, blankRate,
  contractDraft, contractPayload, newRatePayload, rateDraft, ratePayload, validateContractDraft
} from './parameters/forms.js';

// One wording per invalid client field, shared by the create and edit forms so the same mistake
// never gets two different answers.
const CLIENT_NAME_MISSING = 'Informe o nome do cliente antes de salvar o cadastro.';
const CLIENT_CNPJ_MISSING = 'Informe o CNPJ do cliente. Ele é obrigatório para adicionar o cliente e pode ter letras nas 12 primeiras posições.';
const CLIENT_CNPJ_INVALID = 'Informe um CNPJ válido: 12 posições com dígitos ou letras (ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos.';

export default function Parameters({ shared }) {
  const { clients, clientId, setClientId, contractId, setContractId, contracts, refreshScope, invalidateContractRates, refreshData } = shared;
  const { rates, holidays, error, setError, reload, refreshHolidays, lifetime } = useParametersData(contractId);
  const dialog = useDialog();

  const [createClientError, setCreateClientError] = useState(null);
  const [editClientError, setEditClientError] = useState(null);
  const [clientName, setClientName] = useState('');
  const [clientCnpj, setClientCnpj] = useState('');
  // Santa Clara D2: optional contact fields of the create form.
  const [clientEndereco, setClientEndereco] = useState('');
  const [clientWhatsapp, setClientWhatsapp] = useState('');
  const [creatingClient, setCreatingClient] = useState(false);
  const [createClientOpen, setCreateClientOpen] = useState(false);
  const clientCreationInFlight = useRef(false);
  const [editingClient, setEditingClient] = useState(null);
  const [savingClient, setSavingClient] = useState(false);
  const [editingContract, setEditingContract] = useState(null);
  const [savingContract, setSavingContract] = useState(false);
  const [newContract, setNewContract] = useState(blankContract);
  // Keep the new-contract form in step with the contract the operator is already working on, so
  // the modality and type are not silently reset to an unrelated default.
  const referenceContract = contracts.find(contract => contract.id === contractId);
  // The seeded form is only a starting point: once the operator types anything, their numbers win.
  const [newContractTouched, setNewContractTouched] = useState(false);
  useEffect(() => {
    if (!referenceContract || newContractTouched) return;
    setNewContract(blankContract({ mode: referenceContract.billingMode, contractType: referenceContract.contractType }));
  }, [referenceContract?.id, referenceContract?.billingMode, referenceContract?.contractType, newContractTouched]);
  const [editingRate, setEditingRate] = useState(null);
  const [savingRate, setSavingRate] = useState(false);
  const [rate, setRate] = useState(blankRate);
  const [holiday, setHoliday] = useState(blankHoliday);
  const [creatingHoliday, setCreatingHoliday] = useState(false);
  const holidayCreationInFlight = useRef(false);
  // Each date tracks the operation that wrote it; an unlock only removes the entry of the exact
  // operation it verified, so an older verification batch cannot release a newer one.
  const holidayOperationSeq = useRef(0);
  const holidayInFlight = useRef(new Map());
  const holidayAwaiting = useRef(new Map());
  const [pendingHolidays, setPendingHolidays] = useState([]);
  const [holidayVerificationNeeded, setHolidayVerificationNeeded] = useState(false);
  const holidayVerificationRequired = useRef(false);
  const [verifyingHolidays, setVerifyingHolidays] = useState(false);
  const [editingHoliday, setEditingHoliday] = useState(null);
  const [savingHoliday, setSavingHoliday] = useState(false);
  const savingHolidayInFlight = useRef(false);

  const activeClient = clients?.find(client => client.id === clientId) ?? null;
  const clientContracts = contracts?.filter(contract => contract.clientId === clientId) ?? [];
  const activeContract = clientContracts.find(contract => contract.id === contractId) ?? null;
  const canCreateRate = Boolean(contractId) && contracts.some(item => item.id === contractId && item.clientId === clientId);

  const scopeChanged = async (localUpdate, call, errorHint = '', reportError = setError) => {
    try {
      await call();
      const refreshed = await completeScopeMutation(lifetime.current, localUpdate, refreshScope);
      // Every Parâmetros write funnels through here: bump the shared data
      // revision so the mascot's radar and reminders reread contracts, rates
      // and closings at once instead of a minute later (reauditoria 17/12, N1).
      if (refreshed) refreshData?.();
      return refreshed;
    } catch (problem) {
      lifetime.current.run(() => reportError(`${parameterError(problem)}${errorHint}`));
    }
  };
  const runLocally = (call, localUpdate, ratesContractId) => call()
    .then(() => {
      if (ratesContractId) invalidateContractRates?.(ratesContractId);
      lifetime.current.run(localUpdate); refreshData?.();
    })
    .catch(problem => lifetime.current.run(() => setError(parameterError(problem))));

  const renderHolidayLocks = () => lifetime.current.run(() => setPendingHolidays([...new Set([...holidayInFlight.current.keys(), ...holidayAwaiting.current.keys()])]));

  const beginHolidayWork = date => {
    if (!date || holidayInFlight.current.has(date) || holidayAwaiting.current.has(date)) return false;
    holidayOperationSeq.current += 1;
    holidayInFlight.current.set(date, holidayOperationSeq.current);
    renderHolidayLocks();
    return true;
  };

  const settleHolidayWork = date => {
    const operation = holidayInFlight.current.get(date);
    holidayInFlight.current.delete(date);
    const current = holidayAwaiting.current.get(date);
    if (operation !== undefined && (current === undefined || current <= operation)) holidayAwaiting.current.set(date, operation);
    renderHolidayLocks();
  };

  const requireHolidayVerification = required => {
    if (holidayVerificationRequired.current === required) return;
    holidayVerificationRequired.current = required;
    lifetime.current.run(() => setHolidayVerificationNeeded(required));
  };

  // A holiday date stays locked until an authoritative calendar read is applied; a failed or
  // ambiguous outcome fails closed instead of assuming the mutation did not commit.
  const verifyHolidayState = async () => {
    const pending = [...holidayAwaiting.current.entries()];
    if (!pending.length) { requireHolidayVerification(false); return true; }
    lifetime.current.run(() => setVerifyingHolidays(true));
    try {
      const applied = await refreshHolidays();
      if (!applied) { requireHolidayVerification(true); return false; }
      for (const [date, operation] of pending) {
        if (holidayAwaiting.current.get(date) === operation) holidayAwaiting.current.delete(date);
      }
      renderHolidayLocks();
      requireHolidayVerification(holidayAwaiting.current.size > 0);
      return true;
    } finally {
      lifetime.current.run(() => setVerifyingHolidays(false));
    }
  };

  const isMissingHoliday = problem => problem?.status === 404 || problem?.payload?.error === 'not_found';
  // A stale revision means another operator already wrote the values this draft was based on.
  // The draft is closed (not re-sent) so the refreshed list is the only thing the operator can
  // copy into a new, deliberate edit.
  const isHolidayConflict = problem => problem?.payload?.error === 'holiday_version_conflict';

  const runHoliday = async (date, call, { onSuccess, onFailure } = {}) => {
    let failure = null;
    try {
      await call();
    } catch (problem) {
      failure = problem;
      lifetime.current.run(() => setError(holidayError(problem)));
    }
    settleHolidayWork(date);
    if (failure) { if (onFailure) lifetime.current.run(() => onFailure(failure)); }
    else lifetime.current.run(() => onSuccess?.());
    return verifyHolidayState().then(() => failure);
  };

  // A3: drafts and notices belong to the client/contract they were written for.
  // Switching scope clears them instead of letting a previous warning or draft
  // influence the next client. Holidays are global and keep their own draft.
  const scopeDrafts = useRef({ clientId, contractId });
  useEffect(() => {
    const previous = scopeDrafts.current;
    if (previous.clientId === clientId && previous.contractId === contractId) return;
    scopeDrafts.current = { clientId, contractId };
    setError('');
    setCreateClientError(null);
    setEditClientError(null);
    if (previous.clientId !== clientId) {
      // The new-contract draft itself goes, not only its touched flag (auditoria 17/12, H4): a
      // client with no contract starts from the neutral terms, and a client with one keeps the
      // deliberate seeding from the contract now in focus, never the previous client's modality,
      // amounts or type. The draft belongs to the client, so switching the selected contract
      // inside this client still never discards what the operator typed.
      const reference = contracts.find(contract => contract.id === contractId && contract.clientId === clientId);
      setNewContract(reference ? blankContract({ mode: reference.billingMode, contractType: reference.contractType }) : blankContract());
      setNewContractTouched(false);
    }
    setEditingClient(current => (current && current.id !== clientId ? null : current));
    setEditingContract(current => (current && current.id !== contractId ? null : current));
    setEditingRate(null);
    setRate(blankRate());
  }, [clientId, contractId]);

  const selectClient = id => setClientId?.(id);

  const openCreateClient = () => {
    setCreateClientError(null);
    setClientName('');
    setClientCnpj('');
    setClientEndereco('');
    setClientWhatsapp('');
    setCreateClientOpen(true);
  };

  const closeCreateClient = () => {
    if (clientCreationInFlight.current) return;
    setCreateClientError(null);
    setCreateClientOpen(false);
  };

  const createClient = event => {
    event.preventDefault();
    if (clientCreationInFlight.current) return;
    const name = clientName.trim();
    const cnpj = clientCnpj.trim();
    // A malformed CNPJ is refused here with the field named: the API answers with a generic
    // "dados inválidos", which leaves the operator without knowing what to fix.
    if (!name) { setCreateClientError({ field: 'name', message: CLIENT_NAME_MISSING }); return; }
    if (!cnpj) { setCreateClientError({ field: 'cnpj', message: CLIENT_CNPJ_MISSING }); return; }
    if (!validCnpj(cnpj)) { setCreateClientError({ field: 'cnpj', message: CLIENT_CNPJ_INVALID }); return; }
    clientCreationInFlight.current = true;
    setCreateClientError(null);
    setCreatingClient(true);
    const startedClientId = clientId;
    let created;
    return scopeChanged(() => { setClientName(''); setClientCnpj(''); setClientEndereco(''); setClientWhatsapp(''); reload(); }, async () => { created = await api.createClient(name, cnpj, clientEndereco.trim() || undefined, clientWhatsapp.trim() || undefined); }, ' Confira o nome e o CNPJ. Se a conexão falhou, verifique a lista antes de tentar novamente.', message => setCreateClientError({ message }))
      .then(refreshed => {
        // The client just created is the one in focus (auditoria 17/12, H12), unless the operator
        // already chose another client while the create was in flight.
        if (refreshed && created?.id && scopeDrafts.current.clientId === startedClientId) lifetime.current.run(() => setClientId?.(created.id));
      })
      .finally(() => { clientCreationInFlight.current = false; lifetime.current.run(() => { setCreatingClient(false); if (created) setCreateClientOpen(false); }); });
  };

  const saveClient = event => {
    event.preventDefault();
    if (!editingClient) return;
    setEditClientError(null);
    const name = editingClient.name.trim();
    if (!name) { setEditClientError({ field: 'name', message: CLIENT_NAME_MISSING }); return; }
    const stored = clients?.find(client => client.id === editingClient.id);
    const cnpj = (editingClient.cnpj ?? '').trim();
    if (!cnpj && stored?.cnpj) {
      setEditClientError({ field: 'cnpj', message: 'Este cliente já possui CNPJ cadastrado. Para salvar, informe o CNPJ novamente ou cancele a edição; não é possível apagar o CNPJ por este formulário.' });
      return;
    }
    if (cnpj && !validCnpj(cnpj)) {
      setEditClientError({ field: 'cnpj', message: CLIENT_CNPJ_INVALID });
      return;
    }
    setSavingClient(true);
    return scopeChanged(() => { setEditingClient(null); reload(); }, () => api.updateClient(editingClient.id, name, cnpj || undefined, editingClient.endereco, editingClient.whatsapp), '', message => setEditClientError({ message }))
      .finally(() => lifetime.current.run(() => setSavingClient(false)));
  };

  const deleteClient = async client => {
    // Say the block before asking: a client with contracts cannot move to the
    // trash, so promising a restore first only misleads (auditoria 16/12).
    if ((contracts ?? []).some(contract => contract.clientId === client.id)) {
      await dialog.notify(`Não é possível excluir o cliente ${client.name}: existem contratos vinculados. Mova os contratos para a lixeira antes de excluir o cliente.`, 'Cliente com contratos vinculados');
      return;
    }
    if (!await dialog.confirm(`Mover o cliente ${client.name} para a lixeira? Ele poderá ser restaurado.`, 'Mover para a lixeira')) return;
    setSavingClient(true);
    return scopeChanged(
      () => { if (editingClient?.id === client.id) setEditingClient(null); reload(); },
      async () => { await api.deleteClient(client.id); shared.clearDeletedClient(client.id); }
    ).finally(() => lifetime.current.run(() => setSavingClient(false)));
  };

  const createContract = async event => {
    event.preventDefault();
    if (!clientId) { setError('Selecione um cliente antes de criar um contrato.'); return; }
    const invalid = validateContractDraft(newContract);
    if (invalid) { setError(invalid.message); return; }
    setError('');
    let created;
    const refreshed = await scopeChanged(() => {
      reload(); setNewContract(blankContract()); setNewContractTouched(false);
    }, async () => { created = await api.createContract({ clientId, ...contractPayload(newContract) }); });
    if (refreshed && created?.id) lifetime.current.run(() => setContractId?.(created.id, clientId));
  };

  const saveContract = event => {
    event.preventDefault();
    if (!editingContract) return;
    const invalid = validateContractDraft(editingContract, { requirePositiveAmount: false });
    if (invalid) { setError(invalid.message); return; }
    setError('');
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
    return runLocally(() => api.createRate(contractId, newRatePayload(rate)), reload, contractId);
  };

  const saveRate = event => {
    event.preventDefault();
    if (!editingRate || !contractId) return;
    const validationError = validateRate(editingRate);
    if (validationError) { setError(validationError); return; }
    setSavingRate(true);
    return runLocally(
      () => api.updateRate(contractId, editingRate.id, ratePayload(editingRate, editingRate.effectiveTo || null)),
      () => { setEditingRate(null); reload(); },
      contractId
    ).finally(() => lifetime.current.run(() => setSavingRate(false)));
  };

  const deleteRate = async item => {
    if (!contractId || !await dialog.confirm(`Excluir a vigência com início em ${dateBR(item.effectiveFrom)}?`)) return;
    return runLocally(() => api.deleteRate(contractId, item.id), reload, contractId);
  };

  const createHoliday = event => {
    event.preventDefault();
    if (holidayCreationInFlight.current) return;
    const date = holiday.date;
    const name = holiday.name.trim();
    if (!date) { setError('Informe a data do feriado.'); return; }
    if (!name) { setError('Informe o nome do feriado.'); return; }
    if (!beginHolidayWork(date)) { setError('Aguarde a verificação deste feriado antes de registrar novamente.'); return; }
    holidayCreationInFlight.current = true;
    setCreatingHoliday(true);
    return runHoliday(date, () => api.createHoliday({ date, name, scope: holiday.scope }), {
      onSuccess: () => setHoliday(blankHoliday())
    }).finally(() => {
      holidayCreationInFlight.current = false;
      lifetime.current.run(() => setCreatingHoliday(false));
    });
  };

  const startHolidayEdit = item => {
    if (savingHolidayInFlight.current) return;
    if (holidayInFlight.current.has(item.date) || holidayAwaiting.current.has(item.date)) return;
    setError('');
    setEditingHoliday({ date: item.date, name: item.name, scope: item.scope ?? 'national', version: item.version });
  };

  const saveHoliday = event => {
    event.preventDefault();
    if (!editingHoliday || savingHolidayInFlight.current) return;
    const { date } = editingHoliday;
    const name = editingHoliday.name.trim();
    if (!name) { setError('Informe o nome do feriado.'); return; }
    if (!beginHolidayWork(date)) { setError('Aguarde a verificação deste feriado antes de salvar novamente.'); return; }
    savingHolidayInFlight.current = true;
    setSavingHoliday(true);
    return runHoliday(date, () => api.updateHoliday(date, { name, scope: editingHoliday.scope, ...(editingHoliday.version === undefined ? {} : { version: editingHoliday.version }) }), {
      onSuccess: () => setEditingHoliday(current => (current?.date === date ? null : current)),
      onFailure: problem => {
        if (isMissingHoliday(problem) || isHolidayConflict(problem)) setEditingHoliday(current => (current?.date === date ? null : current));
      }
    }).finally(() => {
      savingHolidayInFlight.current = false;
      lifetime.current.run(() => setSavingHoliday(false));
    });
  };

  const toggleHoliday = item => {
    if (!beginHolidayWork(item.date)) return;
    return runHoliday(item.date, () => api.setHolidayEnabled(item.date, item.enabled === false, item.version));
  };

  const deleteHoliday = async item => {
    if (holidayInFlight.current.has(item.date) || holidayAwaiting.current.has(item.date)) return;
    if (!await dialog.confirm(`Excluir o feriado ${item.name} (${dateBR(item.date)})?`)) return;
    if (!beginHolidayWork(item.date)) return;
    return runHoliday(item.date, () => api.deleteHoliday(item.date), {
      onSuccess: () => setEditingHoliday(current => (current?.date === item.date ? null : current))
    });
  };

  const retryHolidayVerification = () => verifyHolidayState();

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

      <MasterDetail
        master={
          <ClientPanel
            clients={clients}
            clientId={clientId}
            editing={editingClient}
            saving={savingClient}
            editError={editClientError}
            onSelect={selectClient}
            onStartEdit={client => { setEditClientError(null); setEditingClient({ id: client.id, name: client.name, cnpj: client.cnpj ?? '', endereco: client.endereco ?? '', whatsapp: client.whatsapp ?? '' }); }}
            onChangeName={name => { setEditClientError(null); setEditingClient({ ...editingClient, name }); }}
            onChangeCnpj={cnpj => { setEditClientError(null); setEditingClient({ ...editingClient, cnpj }); }}
            onChangeEndereco={endereco => { setEditClientError(null); setEditingClient({ ...editingClient, endereco }); }}
            onChangeWhatsapp={whatsapp => { setEditClientError(null); setEditingClient({ ...editingClient, whatsapp }); }}
            onSave={saveClient}
            onCancelEdit={() => { setEditClientError(null); setEditingClient(null); }}
            onDelete={deleteClient}
            onOpenCreate={openCreateClient}
          />
        }
        detail={
          <>
            <ClientAccumulated
              clientId={clientId}
              contracts={clientContracts}
              onOpenMonth={(targetClient, targetContract, targetMonth) => shared.openHistoryClosing(targetClient, targetContract, targetMonth)}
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
              onChangeNew={(key, value) => { setNewContractTouched(true); setNewContract({ ...newContract, [key]: value }); }}
              onCreate={createContract}
            />

            {activeContract ? (
              <ContractDetail activeClient={activeClient} activeContract={activeContract} rates={rates}>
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
              </ContractDetail>
            ) : (
              <div className="panel p-4 text-sm text-soft" role="status">
                <h3 className="mb-2 text-sm font-semibold text-text">Tarifas por vigência</h3>
                {activeClient
                  ? <p className="text-sm leading-relaxed text-soft">{activeClient.name} ainda não tem contrato selecionado. Crie ou selecione um contrato acima para ver e cadastrar as vigências deste cliente.</p>
                  : <p className="text-sm leading-relaxed text-soft">Selecione um cliente na lista ao lado para ver os contratos e as tarifas por vigência.</p>}
              </div>
            )}

            <div className="parameters-global" aria-label="Configuração global">
              <p className="mb-2 text-sm leading-relaxed text-soft">
                Feriados valem para todos os contratos e clientes. Não pertencem ao contrato selecionado acima.
              </p>
              <HolidaysPanel
                holidays={holidays}
                holiday={holiday}
                creatingHoliday={creatingHoliday}
                editingHoliday={editingHoliday}
                savingHoliday={savingHoliday}
                pendingHolidays={pendingHolidays}
                verificationNeeded={holidayVerificationNeeded}
                verifying={verifyingHolidays}
                onChange={(key, value) => setHoliday({ ...holiday, [key]: value })}
                onCreate={createHoliday}
                onToggle={toggleHoliday}
                onStartEdit={startHolidayEdit}
                onChangeEdit={(key, value) => setEditingHoliday({ ...editingHoliday, [key]: value })}
                onSaveEdit={saveHoliday}
                onCancelEdit={() => setEditingHoliday(null)}
                onDelete={deleteHoliday}
                onRetryVerification={retryHolidayVerification}
              />
            </div>
          </>
        }
      />
      {createClientOpen && <ClientCreateDialog
        error={createClientError}
        busy={creatingClient}
        name={clientName}
        cnpj={clientCnpj}
        endereco={clientEndereco}
        whatsapp={clientWhatsapp}
        onNameChange={name => { setCreateClientError(null); setClientName(name); }}
        onCnpjChange={cnpj => { setCreateClientError(null); setClientCnpj(cnpj); }}
        onEnderecoChange={endereco => { setCreateClientError(null); setClientEndereco(endereco); }}
        onWhatsappChange={whatsapp => { setCreateClientError(null); setClientWhatsapp(whatsapp); }}
        onCreate={createClient}
        onClose={closeCreateClient}
      />}
    </section>
  );
}

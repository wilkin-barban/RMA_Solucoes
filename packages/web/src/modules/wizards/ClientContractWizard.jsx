import { useEffect, useId, useRef, useState } from 'react';
import { api, parameterError, validCnpj, validateRate } from '../../api.js';
import WizardDialog from '../../components/WizardDialog.jsx';
import ContractFields from '../parameters/ContractFields.jsx';
import RateFields from '../parameters/RateFields.jsx';
import { blankContract, blankRate, contractPayload, ratePayload, validateContractDraft } from '../parameters/forms.js';

const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function ClientContractWizard({ shared, onClose, onSuccess }) {
  const [step, setStep] = useState(1), [name, setName] = useState(''), [cnpj, setCnpj] = useState('');
  const [contract, setContract] = useState(blankContract), [rate, setRate] = useState(() => ({ ...blankRate(), effectiveFrom: localDate() }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [partial, setPartial] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const created = useRef({}), inFlight = useRef(false);
  const nameField = useRef(null), cnpjField = useRef(null);
  const fieldId = useId();
  useEffect(() => {
    if (step === 1 && !busy && fieldError) (fieldError.field === 'name' ? nameField : cnpjField).current?.focus();
  }, [step, busy, fieldError]);
  const showFieldError = (field, message) => setFieldError({ field, message });
  const fieldAttrs = field => fieldError?.field === field ? { 'aria-invalid': true, 'aria-describedby': fieldId } : {};
  const fieldNotice = field => fieldError?.field === field && <span id={fieldId} className="wizard-error mt-1 block" role="alert">{fieldError.message}</span>;
  const editField = setter => event => { setFieldError(null); setError(''); setter(event.target.value); };
  const update = setter => (key, value) => setter(previous => ({ ...previous, [key]: value }));
  async function next() {
    if (inFlight.current) return;
    setError(''); setFieldError(null);
    if (step === 1) {
      if (created.current.client) { setStep(2); return; }
      const nameInvalid = !name.trim() || name.trim().length > 200;
      const requireName = () => showFieldError('name', 'Informe o nome do cliente com até 200 caracteres.');
      const clientCnpj = cnpj.trim();
      if (!clientCnpj) return nameInvalid ? requireName() : showFieldError('cnpj', 'Informe o CNPJ do cliente.');
      if (!validCnpj(clientCnpj)) return showFieldError('cnpj', 'Informe um CNPJ válido: 12 posições com dígitos ou letras (ex.: 12.ABC.345/01DE-35) e os 2 dígitos verificadores numéricos corretos.');
      inFlight.current = true; setBusy(true);
      try {
        await api.checkClientCnpj(clientCnpj);
        if (nameInvalid) requireName();
        else setStep(2);
      } catch (problem) {
        if (problem?.payload?.error === 'cnpj_already_used') showFieldError('cnpj', parameterError(problem));
        else setError('Não foi possível verificar o CNPJ. Tente novamente.');
      } finally { inFlight.current = false; setBusy(false); }
      return;
    }
    if (step === 2) {
      const invalidContract = validateContractDraft(contract);
      if (invalidContract) return setError(invalidContract.message);
    }
    if (step < 3) { setStep(step + 1); return; }
    const invalid = validateRate(rate) || (rate.effectiveTo && rate.effectiveTo < rate.effectiveFrom ? 'A data final deve ser posterior ao início da vigência.' : '') || (['lunchMinutes', 'dinnerMinutes'].some(key => !/^\d+$/.test(String(rate[key]))) ? 'Informe minutos válidos para as pausas.' : '');
    if (invalid) return setError(invalid);
    inFlight.current = true; setBusy(true);
    try {
      if (!created.current.client) created.current.client = await api.createClient(name.trim(), cnpj.trim());
      if (!created.current.contract) created.current.contract = await api.createContract({ clientId: created.current.client.id, ...contractPayload(contract) });
      if (!created.current.rate) created.current.rate = await api.createRate(created.current.contract.id, ratePayload(rate, rate.effectiveTo || null));
      (shared.anchorScope ?? shared.selectScope)(created.current.client.id, created.current.contract.id);
      await shared.refreshScope();
      shared.refreshData(); onSuccess('Cliente, contrato e vigência cadastrados com sucesso.');
    } catch (problem) {
      if (!created.current.client && problem?.payload?.error === 'cnpj_already_used') {
        setStep(1); showFieldError('cnpj', parameterError(problem));
        return;
      }
      const progress = created.current.contract ? 'O cliente e o contrato já foram criados. Corrija a vigência e retome o cadastro; eles não serão duplicados.' : created.current.client ? 'O cliente já foi criado e já aparece na lista. Revise o contrato e retome o cadastro; o cliente não será duplicado.' : 'Nenhum cadastro confirmado. Revise os dados antes de tentar novamente.';
      // A partial alta must be visible at once: refresh the client/contract lists
      // now instead of leaving the new client hidden until a manual reload (A1),
      // and go back to the step whose field failed so it can be fixed in place.
      if (created.current.client) {
        setPartial(progress);
        try { await shared.refreshScope(); shared.refreshData(); } catch { /* the resume button still works from the wizard state */ }
        if (!created.current.contract) setStep(2);
      }
      setError(created.current.client ? `${parameterError(problem)} Se a conexão falhou, confira em Parâmetros antes de repetir.` : `${parameterError(problem)} ${progress} Se a conexão falhou, confira em Parâmetros antes de repetir.`);
    } finally { inFlight.current = false; setBusy(false); }
  }
  return <WizardDialog title="Novo cliente e contrato" subtitle="Cadastre o cliente, a modalidade e a primeira vigência." step={step} busy={busy} error={error} onClose={onClose} onBack={() => { setError(''); setStep(step - 1); }} onNext={next} nextLabel={partial ? 'Retomar cadastro' : step === 3 ? 'Criar cliente e contrato' : undefined}>
    {partial && <p className="inline-message inline-message--warn" role="status">{partial}</p>}
    {step === 1 && <div className="wizard-grid">
      <div>
        <label className="wizard-label" htmlFor={`${fieldId}-name`}>Nome do cliente</label>
        <input id={`${fieldId}-name`} ref={nameField} className="field mt-1" required value={name} maxLength={200} disabled={!!created.current.client || busy} {...fieldAttrs('name')} onChange={editField(setName)} />
        {fieldNotice('name')}
      </div>
      <div>
        <label className="wizard-label" htmlFor={`${fieldId}-cnpj`}>CNPJ</label>
        <input id={`${fieldId}-cnpj`} ref={cnpjField} className="field mt-1" required name="cnpj" maxLength={18} placeholder="00.000.000/0000-00" autoCapitalize="characters" value={cnpj} disabled={!!created.current.client || busy} {...fieldAttrs('cnpj')} onChange={editField(setCnpj)} />
        {fieldNotice('cnpj')}
      </div>
    </div>}
    {step === 2 && <fieldset disabled={!!created.current.contract || busy} className="wizard-grid"><ContractFields value={contract} onChange={update(setContract)} /></fieldset>}
    {step === 3 && <><p className="wizard-subtitle">A vigência inicial permite calcular e cobrar os atendimentos do contrato.</p><fieldset disabled={busy} className="wizard-grid"><RateFields value={rate} onChange={update(setRate)} /></fieldset></>}
  </WizardDialog>;
}

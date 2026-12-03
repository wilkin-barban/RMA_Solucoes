import { useRef, useState } from 'react';
import { api, parameterError, validateRate } from '../../api.js';
import WizardDialog from '../../components/WizardDialog.jsx';
import ContractFields from '../parameters/ContractFields.jsx';
import RateFields from '../parameters/RateFields.jsx';
import { blankContract, blankRate, contractPayload, ratePayload } from '../parameters/forms.js';

const localDate = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);

export default function ClientContractWizard({ shared, onClose, onSuccess }) {
  const [step, setStep] = useState(1), [name, setName] = useState(''), [cnpj, setCnpj] = useState('');
  const [contract, setContract] = useState(blankContract), [rate, setRate] = useState(() => ({ ...blankRate(), effectiveFrom: localDate() }));
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const created = useRef({});
  const update = setter => (key, value) => setter(previous => ({ ...previous, [key]: value }));
  async function next() {
    setError('');
    if (step === 1 && (!name.trim() || name.trim().length > 200)) return setError('Informe o nome do cliente com até 200 caracteres.');
    if (step === 1 && !/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/.test(cnpj.trim())) return setError('Informe o CNPJ com 14 dígitos ou no formato 00.000.000/0000-00.');
    if (step === 2 && (!/^\d+$/.test(contract.paymentTermDays) || !Number.isSafeInteger(Number(contract.paymentTermDays)) || (contract.contractType === 'FIXED_MONTHLY' && (!/^\d+(?:\.\d{1,2})?$/.test(contract.monthlyFee) || !Number.isSafeInteger(Math.round(Number(contract.monthlyFee) * 100)))))) return setError('Informe uma mensalidade válida e um prazo de pagamento em dias não negativos.');
    if (step === 2 && contract.contractType !== 'FIXED_MONTHLY' && contract.mode === 'RETAINER_WITH_INCLUDED_VISITS' && (!/^\d+$/.test(contract.includedVisits) || !Number.isSafeInteger(Number(contract.includedVisits)) || contract.retainer.trim() === '' || !Number.isFinite(Number(contract.retainer)) || Number(contract.retainer) < 0 || !Number.isSafeInteger(Math.round(Number(contract.retainer) * 100)))) return setError('Informe visitas e abono válidos e não negativos.');
    if (step < 3) { setStep(step + 1); return; }
    const invalid = validateRate(rate) || (rate.effectiveTo && rate.effectiveTo < rate.effectiveFrom ? 'A data final deve ser posterior ao início da vigência.' : '') || (['lunchMinutes', 'dinnerMinutes'].some(key => !/^\d+$/.test(String(rate[key]))) ? 'Informe minutos válidos para as pausas.' : '');
    if (invalid) return setError(invalid);
    setBusy(true);
    try {
      if (!created.current.client) created.current.client = await api.createClient(name.trim(), cnpj.trim());
      if (!created.current.contract) created.current.contract = await api.createContract({ clientId: created.current.client.id, ...contractPayload(contract) });
      if (!created.current.rate) created.current.rate = await api.createRate(created.current.contract.id, ratePayload(rate, rate.effectiveTo || null));
      shared.selectScope(created.current.client.id, created.current.contract.id);
      await shared.refreshScope();
      shared.refreshData(); onSuccess('Cliente, contrato e vigência cadastrados com sucesso.');
    } catch (problem) {
      const progress = created.current.contract ? 'O cliente e o contrato já foram criados. Corrija a vigência e tente novamente; eles não serão duplicados.' : created.current.client ? 'O cliente já foi criado. Revise o contrato e tente novamente; o cliente não será duplicado.' : 'Nenhum cadastro confirmado. Revise os dados antes de tentar novamente.';
      setError(`${parameterError(problem)} ${progress} Se a conexão falhou, confira em Parâmetros antes de repetir.`);
    } finally { setBusy(false); }
  }
  return <WizardDialog title="Novo cliente e contrato" subtitle="Cadastre o cliente, a modalidade e a primeira vigência." step={step} busy={busy} error={error} onClose={onClose} onBack={() => { setError(''); setStep(step - 1); }} onNext={next} nextLabel={step === 3 ? 'Criar cliente e contrato' : undefined}>
    {step === 1 && <div className="wizard-grid"><label className="wizard-label">Nome do cliente<input className="field mt-1" value={name} maxLength={200} disabled={!!created.current.client || busy} onChange={event => setName(event.target.value)} /></label><label className="wizard-label">CNPJ<input className="field mt-1" name="cnpj" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" value={cnpj} disabled={!!created.current.client || busy} onChange={event => setCnpj(event.target.value)} /></label></div>}
    {step === 2 && <fieldset disabled={!!created.current.contract || busy} className="wizard-grid"><ContractFields value={contract} onChange={update(setContract)} /></fieldset>}
    {step === 3 && <><p className="wizard-subtitle">A vigência inicial permite calcular e cobrar os atendimentos do contrato.</p><fieldset disabled={busy} className="wizard-grid"><RateFields value={rate} onChange={update(setRate)} /></fieldset></>}
  </WizardDialog>;
}

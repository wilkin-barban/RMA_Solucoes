import { useEffect, useState } from 'react';
import { api, parameterError } from '../../api.js';
import { brl, hours } from '../../format.js';
import WizardDialog from '../../components/WizardDialog.jsx';

const transitions = { DRAFT: ['SENT', 'Enviar para conferência'], SENT: ['BILLED', 'Marcar como faturado'], BILLED: ['PAID', 'Marcar como pago'] };
const labels = { DRAFT: 'Rascunho', SENT: 'Enviado', BILLED: 'Faturado', PAID: 'Pago' };
export default function ClosingWizard({ shared, onClose, onSuccess }) {
  const [step, setStep] = useState(1), [contractId, setContractId] = useState(shared.contractId), [month, setMonth] = useState(shared.month);
  const [result, setResult] = useState(null), [error, setError] = useState(''), [busy, setBusy] = useState(false), [attempt, setAttempt] = useState(0);
  const selected = shared.contracts.find(item => item.id === contractId);
  const client = shared.clients.find(item => item.id === selected?.clientId);
  useEffect(() => {
    let active = true;
    if (step !== 2 || !selected || !month) return () => { active = false; };
    setResult(null); setError('');
    Promise.all([api.closings(contractId), api.summary(contractId, month)]).then(([list, summary]) => {
      if (active) {
        if (!summary?.totals) setError('Resumo indisponível para este contrato e mês.');
        else setResult({ closing: list.find(item => item.month === month) ?? null, summary });
      }
    }).catch(problem => { if (active) setError(parameterError(problem)); });
    return () => { active = false; };
  }, [step, contractId, month, attempt]);
  async function pdf() {
    setBusy(true); setError('');
    try {
      const response = await api.closingPdf(result.closing.id);
      const url = URL.createObjectURL(await response.blob());
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (problem) { setError(problem?.payload?.detail ?? parameterError(problem)); }
    finally { setBusy(false); }
  }
  async function next() {
    setError('');
    if (step === 1) {
      if (!selected || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return setError('Selecione um contrato e um mês válido.');
      setStep(2); return;
    }
    if (step === 2) { if (result) setStep(3); return; }
    if (!result || (result.closing && !transitions[result.closing.state])) return;
    setBusy(true);
    try {
      if (!result.closing) await api.createClosing({ contractId, month });
      else await api.transition(result.closing.id, transitions[result.closing.state][0]);
      shared.selectScope(selected.clientId, contractId); shared.setMonth(month); shared.refreshData(); onSuccess('Fechamento atualizado com sucesso.');
    } catch (problem) { setError(parameterError(problem)); }
    finally { setBusy(false); }
  }
  const closing = result?.closing;
  return <WizardDialog title="Fechamento assistido" subtitle="Confira o mês e execute a próxima ação disponível." step={step} busy={busy} error={error} onClose={onClose} onBack={() => { setError(''); setStep(step - 1); }} onNext={step === 3 && closing && !transitions[closing.state] ? undefined : next} nextDisabled={step === 2 && !result} nextLabel={step === 3 ? closing ? transitions[closing.state]?.[1] : 'Criar rascunho' : undefined}>
    {step === 1 && <div className="wizard-grid"><label className="wizard-label">Contrato<select className="field mt-1" value={contractId} onChange={event => setContractId(event.target.value)}><option value="">Selecione</option>{shared.contracts.map(item => <option key={item.id} value={item.id}>{shared.clients.find(c => c.id === item.clientId)?.name ?? 'Cliente'} · {item.id.slice(0, 8)}</option>)}</select></label><label className="wizard-label">Mês<input className="field mt-1" type="month" value={month} onChange={event => setMonth(event.target.value)} /></label></div>}
    {step === 2 && <>{!result && !error && <p>Carregando resumo…</p>}{error && <button type="button" className="btn" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>}{result && <><p><strong>{client?.name ?? 'Cliente'}</strong> · {month}</p><p>Situação: {closing ? labels[closing.state] ?? closing.state : 'Sem fechamento'}</p><dl className="wizard-totals">{[['Normal', hours(result.summary.totals.normalMinutes)], ['Extra', hours(result.summary.totals.extraMinutes)], ['Especial', hours(result.summary.totals.specialMinutes)], ['Total', brl(result.summary.totals.amountCents)]].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>}</>}
    {step === 3 && <><p>{closing ? `Situação atual: ${labels[closing.state] ?? closing.state}.` : 'Ainda não existe fechamento para este mês.'}</p><p>{closing?.state === 'PAID' ? 'Este fechamento já foi pago.' : closing && !transitions[closing.state] ? 'Não há ação disponível para esta situação.' : `Próxima ação: ${closing ? transitions[closing.state][1] : 'Criar rascunho'}.`}</p>{closing && <button type="button" className="btn mt-3" disabled={busy} onClick={pdf}>Abrir PDF</button>}</>}
  </WizardDialog>;
}

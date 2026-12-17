import { useEffect, useId, useRef } from 'react';
import { handleDialogKey, restoreDialogFocus } from './DialogProvider.jsx';

export default function WizardDialog({ title, subtitle, step, total = 3, busy, error, onClose, onBack, onNext, nextLabel, nextDisabled, nextDescribedBy, children }) {
  const panel = useRef(null);
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement;
    const node = panel.current;
    node?.focus();
    const keydown = event => handleDialogKey(event, node, document.activeElement, () => { if (!latest.current.busy) latest.current.onClose(); });
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); restoreDialogFocus(previous); };
  }, []);
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={panel} className="dialog-panel wizard-panel" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <header><p className="wizard-step">Passo {step} de {total}</p><h2 id={titleId} className="dialog-title">{title}</h2>{subtitle && <p className="wizard-subtitle">{subtitle}</p>}</header>
      <div className="wizard-body">{children}{error && <p className="wizard-error" role="alert">{error}</p>}</div>
      <footer className="dialog-actions wizard-actions">
        {step > 1 && <button data-support-explain="global-wizard-back" type="button" className="btn" disabled={busy} onClick={onBack}>Voltar</button>}
        <button data-support-explain="global-cancel" type="button" className="btn" disabled={busy} onClick={onClose}>Cancelar</button>
        {onNext && <button data-support-explain={step === total ? 'global-wizard-finish' : 'global-wizard-next'} type="button" className="btn btn-primary" disabled={busy || nextDisabled} aria-describedby={nextDescribedBy} onClick={onNext}>{busy ? 'Aguarde…' : nextLabel ?? (step === total ? 'Concluir' : 'Próximo')}</button>}
      </footer>
    </div>
  </div>;
}

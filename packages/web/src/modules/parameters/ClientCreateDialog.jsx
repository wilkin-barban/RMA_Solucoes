import { useEffect, useId, useRef } from 'react';
import { handleDialogKey, restoreDialogFocus } from '../../components/DialogProvider.jsx';
import { fieldAttrs, fieldError } from './clientFormFields.jsx';

export default function ClientCreateDialog({
  error,
  busy,
  name,
  cnpj,
  endereco,
  whatsapp,
  onNameChange,
  onCnpjChange,
  onEnderecoChange,
  onWhatsappChange,
  onCreate,
  onClose
}) {
  const panel = useRef(null);
  const latest = useRef({ busy, onClose });
  latest.current = { busy, onClose };
  const titleId = useId();
  useEffect(() => {
    const previous = document.activeElement;
    const node = panel.current;
    node?.focus();
    const keydown = event => handleDialogKey(event, node, document.activeElement, () => {
      if (!latest.current.busy) latest.current.onClose();
    });
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); restoreDialogFocus(previous); };
  }, []);
  return <div className="dialog-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={panel} className="dialog-panel client-create-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}>
      <header className="mb-3 border-b border-line-soft pb-2">
        <h2 id={titleId} className="dialog-title">Novo cliente</h2>
        <p className="text-xs text-muted">Cadastre nome, CNPJ e contatos opcionais.</p>
      </header>
      <form onSubmit={onCreate} className="client-create-form" noValidate>
        {fieldError(error, undefined, 'client-create-error')}
        <label className="min-w-0 text-xs text-muted" htmlFor="client-name">
          Nome do cliente
          <input
            id="client-name" {...fieldAttrs(error, 'name', 'client-name-error')}
            className="field mt-1"
            required
            maxLength={200}
            value={name}
            onChange={event => onNameChange(event.target.value)}
          />
          {fieldError(error, 'name', 'client-name-error')}
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-cnpj">
          CNPJ
          <input
            id="client-cnpj" {...fieldAttrs(error, 'cnpj', 'client-cnpj-error')}
            className="field cnpj-field mt-1"
            required
            name="cnpj"
            maxLength={18}
            placeholder="00.000.000/0000-00"
            autoCapitalize="characters"
            value={cnpj}
            onChange={event => onCnpjChange(event.target.value)}
          />
          {fieldError(error, 'cnpj', 'client-cnpj-error')}
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-endereco">
          Endereço do cliente (opcional)
          <input id="client-endereco" className="field mt-1" maxLength={300} value={endereco} onChange={event => onEnderecoChange(event.target.value)} />
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-whatsapp">
          WhatsApp do cliente (opcional)
          <input id="client-whatsapp" className="field mt-1" type="tel" maxLength={32} placeholder="(41) 99999-9999" value={whatsapp} onChange={event => onWhatsappChange(event.target.value)} />
        </label>
        <div className="dialog-actions">
          <button data-support-explain="global-cancel" className="btn" type="button" disabled={busy} onClick={onClose}>Cancelar</button>
          <button data-support-target="parameters-save-new-client" className="btn btn-primary" type="submit" disabled={busy}>
            {busy ? 'Salvando…' : 'Salvar cliente'}
          </button>
        </div>
      </form>
    </div>
  </div>;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';

const DialogContext = createContext(null);

export const canShowAppDialog = (dialog, helpOpen) => Boolean(dialog) && !helpOpen;
export const restoreDialogFocus = element => { if (element?.isConnected) element.focus(); };
export const createErrorReporter = (notify, setError) => message => {
  setError(message);
  if (message) return notify(message);
};

export function useErrorState() {
  const [error, setError] = useState('');
  const dialog = useDialog();
  const report = useMemo(() => createErrorReporter(message => dialog?.notify(message), setError), [dialog]);
  return [error, report];
}

export function handleDialogKey(event, node, activeElement, onClose) {
  if (event.key === 'Escape') { event.preventDefault(); onClose(false); return; }
  if (event.key !== 'Tab') return;
  const controls = [...node.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')];
  if (!controls.length) { event.preventDefault(); node.focus(); return; }
  const first = controls[0], last = controls[controls.length - 1];
  if (event.shiftKey && (activeElement === first || !node.contains(activeElement))) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && (activeElement === last || !node.contains(activeElement))) { event.preventDefault(); first.focus(); }
}

export function DialogView({ dialog, onClose }) {
  const panel = useRef(null);
  useEffect(() => {
    const previous = document.activeElement;
    const node = panel.current;
    node?.querySelector('button')?.focus();
    const keydown = event => handleDialogKey(event, node, document.activeElement, onClose);
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); restoreDialogFocus(previous); };
  }, [onClose]);
  return (
    <div className="dialog-backdrop">
      <div ref={panel} className="dialog-panel" role="dialog" aria-modal="true" aria-labelledby="app-dialog-title" aria-describedby="app-dialog-message" tabIndex={-1}>
        <h2 id="app-dialog-title" className="dialog-title">{dialog.title}</h2>
        <p id="app-dialog-message" className="dialog-message">{dialog.message}</p>
        <div className="dialog-actions">
          {dialog.kind === 'confirm' && <button data-support-explain="global-cancel" type="button" className="btn" onClick={() => onClose(false)}>Cancelar</button>}
          <button data-support-explain={dialog.kind === 'confirm' ? 'global-confirm' : 'global-help-understood'} type="button" className="btn btn-primary" onClick={() => onClose(true)}>{dialog.kind === 'confirm' ? 'Confirmar' : 'Entendido'}</button>
        </div>
      </div>
    </div>
  );
}

export function DialogProvider({ children }) {
  const [queue, setQueue] = useState([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const pending = useRef(new Set());
  const open = useCallback((kind, message, title) => new Promise(resolve => {
    const item = { kind, message, title: title || (kind === 'confirm' ? 'Confirmar ação' : 'Atenção'), resolve };
    pending.current.add(item);
    setQueue(current => [...current, item]);
  }), []);
  const current = queue[0];
  const close = useCallback(result => {
    if (!current || !pending.current.delete(current)) return;
    current.resolve(result);
    setQueue(items => items.filter(item => item !== current));
  }, [current]);
  useEffect(() => () => { pending.current.forEach(item => item.resolve(false)); pending.current.clear(); }, []);
  const api = useMemo(() => ({ confirm: (message, title) => open('confirm', message, title), notify: (message, title) => open('notify', message, title), helpOpen, setHelpOpen, appDialogOpen: canShowAppDialog(current, helpOpen) }), [open, helpOpen, current]);
  return <DialogContext.Provider value={api}>{children}{canShowAppDialog(current, helpOpen) && <DialogView dialog={current} onClose={close} />}</DialogContext.Provider>;
}

export function useDialog() { return useContext(DialogContext); }


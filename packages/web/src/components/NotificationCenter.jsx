import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

const severityClass = { danger: 'text-danger-text', warning: 'text-warn' };
const ruleLabels = {
  overdue_payment: 'Pagamento atrasado',
  payment_due_soon: 'Vencimento próximo',
  missing_closing: 'Sem fechamento',
  invoice_mismatch: 'Fatura divergente',
  sent_without_invoice: 'Sem fatura externa'
};

export default function NotificationCenter({ onOpenClosing }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const boxRef = useRef(null);

  // Every load carries a sequence: a late response from an older load must never overwrite the
  // current list (for example, a list captured before a dismissal that just reached the API).
  const loadSeq = useRef(0);
  const load = useCallback(async () => {
    const seq = loadSeq.current + 1;
    loadSeq.current = seq;
    try {
      await api.refreshNotifications();
      const rows = await api.notifications();
      if (seq !== loadSeq.current) return;
      setItems(rows);
      setError(false);
    } catch { if (seq === loadSeq.current) setError(true); }
  }, []);

  useEffect(() => {
    load();
    const onWake = () => { if (!document.hidden) load(); };
    window.addEventListener('focus', onWake);
    document.addEventListener('visibilitychange', onWake);
    // The scheduler runs daily while the panel may stay open for hours; a bounded poll keeps the
    // badge truthful without a subscription channel.
    const timer = setInterval(() => { if (!document.hidden) load(); }, 5 * 60 * 1000);
    return () => {
      window.removeEventListener('focus', onWake);
      document.removeEventListener('visibilitychange', onWake);
      clearInterval(timer);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    const onClick = event => { if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('mousedown', onClick); };
  }, [open]);

  async function dismiss(item) {
    // Dismissing wins over any list request already in flight.
    loadSeq.current += 1;
    setBusy(true);
    try {
      await api.dismissNotification(item.id);
      // A load may have started while this request was in flight and captured the row before the
      // server committed; invalidating again makes that response stale instead of authoritative.
      loadSeq.current += 1;
      setItems(current => current.filter(row => row.id !== item.id));
    }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  const count = items?.length ?? 0;
  return <div className="relative" ref={boxRef}>
    <button type="button" className="notification-trigger" data-support-target="global-notifications" aria-label={count ? `Notificações (${count} não lidas)` : 'Notificações'} aria-expanded={open} onClick={() => { setOpen(!open); if (!open) load(); }}>
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M9 2.2a4.3 4.3 0 00-4.3 4.3v3L3.2 12h11.6l-1.5-2.5v-3A4.3 4.3 0 009 2.2zM7.4 14.2a1.7 1.7 0 003.2 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {count > 0 && <span className="ml-1 rounded-full bg-warn px-1.5 text-xs font-semibold text-field" aria-hidden="true">{count}</span>}
    </button>
    {open && <div className="notification-panel z-30 rounded-lg border border-line bg-field p-3 shadow-xl" role="dialog" aria-label="Central de notificações">
      <div className="mb-2 flex items-center justify-between"><h2 className="text-sm font-semibold">Notificações</h2><button data-support-target="global-notification-close" type="button" className="text-xs underline" onClick={() => setOpen(false)}>Fechar</button></div>
      {error && <p role="alert" className="inline-message inline-message--danger">Não foi possível atualizar as notificações. <button data-support-target="global-notification-retry" type="button" className="underline" onClick={load}>Tentar novamente</button></p>}
      {!error && items == null && <p role="status" className="inline-message inline-message--info">Carregando notificações…</p>}
      {!error && items?.length === 0 && <p className="text-xs text-muted">Nenhuma pendência no momento.</p>}
      {items?.length > 0 && <ul className="max-h-80 space-y-2 overflow-y-auto">
        {items.map(item => <li key={item.id} className="rounded border border-line-soft p-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className={`font-semibold ${severityClass[item.severity] ?? 'text-soft'}`}>{item.title}</p>
              <p className="text-xs text-muted">{ruleLabels[item.rule] ?? item.rule}</p>
              <p className="mt-1 text-soft">{item.message}</p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {item.closingId && <button data-support-target="global-notification-closing" type="button" className="btn text-xs" aria-label={`Abrir fechamento: ${item.title}`} onClick={() => { onOpenClosing?.(item); setOpen(false); }}>Abrir fechamento</button>}
            {!item.closingId && item.contractId && <button data-support-target="global-notification-contract" type="button" className="btn text-xs" aria-label={`Abrir contrato: ${item.title}`} onClick={() => { onOpenClosing?.(item); setOpen(false); }}>Abrir contrato</button>}
            <button data-support-target="global-dismiss-notification" type="button" className="btn text-xs" aria-label={`Dispensar: ${item.title}`} disabled={busy} onClick={() => dismiss(item)}>Dispensar</button>
          </div>
        </li>)}
      </ul>}
    </div>}
  </div>;
}

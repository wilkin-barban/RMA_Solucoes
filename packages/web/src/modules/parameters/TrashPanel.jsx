import { useEffect, useState } from 'react';
import { api, parameterError } from '../../api.js';
import { dateBR } from '../../format.js';
import { useDialog } from '../../components/DialogProvider.jsx';

export async function restoreTrashContract(item, { confirm, restore, remove, refreshScope }) {
  if (!await confirm(`Restaurar o contrato de ${item.clientName}?`, 'Restaurar contrato')) return;
  await restore(item.id);
  remove(item.id);
  await refreshScope();
}

export function TrashContents({ items, onRestore, saving }) {
  if (!items.length) return <p className="text-sm text-[#9FB3BF]">A lixeira está vazia.</p>;
  return <ul className="space-y-2">{items.map(item => {
    const deleted = item.deletedAt ? `${dateBR(item.deletedAt.slice(0, 10))} ${item.deletedAt.slice(11, 16)} (UTC)` : 'Data indisponível';
    return <li key={item.id} className="rounded-lg border border-[#1D3A47] bg-[#0F2430] p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-[#E6EEF3]">{item.clientName}</p>
          <p className="text-[#CFE0E9]">{item.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono com visitas incluídas' : 'Por hora desde a primeira visita'}</p>
          <p className="mt-1 text-xs text-[#9FB3BF]">Excluído em {deleted} · Operador: {item.deletedByName || item.deletedBy || 'Não informado'}</p>
        </div>
        <button type="button" className="btn text-xs" disabled={saving} onClick={() => onRestore(item)} aria-label={`Restaurar contrato de ${item.clientName}`}>Restaurar</button>
      </div>
    </li>;
  })}</ul>;
}

export default function TrashPanel({ refreshScope, revision }) {
  const dialog = useDialog();
  const [open, setOpen] = useState(true);
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setItems(null);
    setError('');
    api.contractTrash().then(value => { if (active) setItems(value); })
      .catch(() => { if (active) setError('Não foi possível carregar a lixeira. Tente novamente.'); });
    return () => { active = false; };
  }, [open, revision, attempt]);

  const restore = async item => {
    setSaving(true);
    setError('');
    try {
      await restoreTrashContract(item, {
        confirm: dialog.confirm,
        restore: api.restoreContract,
        remove: id => setItems(current => current?.filter(entry => entry.id !== id)),
        refreshScope
      });
    } catch (problem) { setError(parameterError(problem)); }
    finally { setSaving(false); }
  };

  return <details className="panel min-w-0 p-4 xl:col-span-2" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold text-[#E6EEF3]">Lixeira de contratos{items?.length ? ` (${items.length})` : ''}</summary>
    <div className="mt-3 space-y-3">
      <p className="text-xs text-[#9FB3BF]">Contratos movidos para a lixeira podem ser restaurados com suas vigências.</p>
      {error && <div role="alert" className="text-sm text-[#FCA5A5]">{error} {!items && <button type="button" className="btn text-xs" onClick={() => setAttempt(value => value + 1)}>Tentar novamente</button>}</div>}
      {items ? <TrashContents items={items} onRestore={restore} saving={saving} /> : !error && <p className="text-sm text-[#9FB3BF]">Carregando lixeira...</p>}
    </div>
  </details>;
}

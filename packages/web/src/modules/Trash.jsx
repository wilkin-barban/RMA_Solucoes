import { useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import { useDialog } from '../components/DialogProvider.jsx';

const labels = { clients: 'clientes', contracts: 'contratos', all: 'toda a lixeira' };
const auditLabels = {
  'client.trashed': 'Cliente movido para a lixeira', 'client.restored': 'Cliente restaurado', 'client.purged': 'Cliente excluído definitivamente',
  'contract.trashed': 'Contrato movido para a lixeira', 'contract.restored': 'Contrato restaurado', 'contract.purged': 'Contrato excluído definitivamente',
  'part.created': 'Peça criada', 'part.updated': 'Peça atualizada', 'part.deleted': 'Peça excluída',
  'part.photo_added': 'Foto adicionada', 'part.photo_deleted': 'Foto excluída'
};
const entityLabels = { client: 'Cliente', contract: 'Contrato', part: 'Peça' };
const shortId = id => id ? `${id.slice(0, 8)}…` : '—';
// The operator's own clock, like every other time in the panel: the stored UTC instant used to be
// printed as-is, three hours away from the day the work happened (auditoria 17/12, H14).
export const trashTimestamp = value => {
  const instant = value ? new Date(value) : null;
  return instant && !Number.isNaN(instant.getTime())
    ? instant.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')
    : 'Data indisponível';
};
const timestamp = trashTimestamp;

export async function performTrashAction(target, action, { confirm, mutate, refresh }) {
  const scope = target === 'clients' ? ' Os contratos desses clientes que já estão na lixeira também serão excluídos.' : '';
  const message = action === 'purge'
    ? `Esvaziar ${labels[target]}?${scope} A exclusão é permanente. Um backup automático será criado antes da operação.`
    : `Restaurar ${action === 'client' ? 'este cliente' : 'este contrato'}?`;
  if (!await confirm(message, action === 'purge' ? 'Esvaziar lixeira' : 'Restaurar')) return;
  await mutate();
  await refresh();
}

export function TrashContents({ data, events, onRestore, onPurge, saving, onMoreAudit, moreAudit }) {
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted">Restaure registros ou exclua-os definitivamente. A exclusão definitiva cria um backup automático.</p>
      <span className="grid gap-1">
        <button data-support-explain="trash-purge-all" type="button" className="btn btn-danger" disabled={saving || (!data.clients.length && !data.contracts.length)} aria-describedby={saving || (!data.clients.length && !data.contracts.length) ? 'trash-purge-all-reason' : undefined} onClick={() => onPurge('all')}>Esvaziar toda a lixeira</button>
        {(saving || (!data.clients.length && !data.contracts.length)) && <span id="trash-purge-all-reason" className="text-xs text-muted">{saving ? 'Aguarde a operação em andamento na lixeira.' : 'A lixeira está vazia: não há clientes nem contratos para excluir.'}</span>}
      </span>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      {['clients', 'contracts'].map(kind => <section key={kind} className="panel min-w-0 p-4" aria-labelledby={`trash-${kind}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`trash-${kind}`} className="font-semibold text-text">{kind === 'clients' ? 'Clientes' : 'Contratos'} ({data[kind].length})</h2>
          <span className="grid gap-1">
            <button data-support-explain={kind==='clients'?'trash-purge-clients':'trash-purge-contracts'} type="button" className="btn btn-danger text-xs" disabled={saving || !data[kind].length} aria-describedby={saving || !data[kind].length ? `trash-purge-${kind}-reason` : undefined} onClick={() => onPurge(kind)}>Esvaziar {labels[kind]}</button>
            {(saving || !data[kind].length) && <span id={`trash-purge-${kind}-reason`} className="text-xs text-muted">{saving ? 'Aguarde a operação em andamento na lixeira.' : `Não há ${labels[kind]} na lixeira para excluir.`}</span>}
          </span>
        </div>
        {!data[kind].length ? <p className="mt-3 text-sm text-muted">Nenhum registro nesta seção.</p> : <ul className="mt-3 space-y-2">{data[kind].map(item => <li key={item.id} className="rounded-lg border border-line-soft bg-field p-3 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-3"><div>
            <p className="font-semibold text-text">{kind === 'clients' ? 'Cliente' : 'Contrato'}: {item.name || item.clientName}</p>
            {kind === 'contracts' && <p className="text-soft">{item.billingMode === 'RETAINER_WITH_INCLUDED_VISITS' ? 'Abono com visitas incluídas' : 'Por hora desde a primeira visita'}</p>}
            <p className="mt-1 text-xs text-muted">Excluído em {timestamp(item.deletedAt)} · Operador: {item.deletedByName || 'Não informado'}</p>
            {item.clientTrashed && <p className="mt-2 inline-message inline-message--danger">É necessário restaurar o cliente primeiro.</p>}
          </div><button data-support-target={kind==='clients'?'trash-restore-client':'trash-restore-contract'} type="button" className="btn text-xs" disabled={saving || item.clientTrashed} onClick={() => onRestore(kind, item)} aria-label={`Restaurar ${kind === 'clients' ? 'cliente' : 'contrato de'} ${item.name || item.clientName}`}>Restaurar</button></div>
        </li>)}</ul>}
      </section>)}
    </div>
    <section className="panel min-w-0 p-4" aria-labelledby="audit-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="audit-title" className="font-semibold text-text">Histórico de auditoria</h2>
        {moreAudit && <button data-support-target="trash-audit" type="button" className="btn text-xs" onClick={onMoreAudit}>Carregar mais</button>}
      </div>
      {events === null ? <p className="mt-3 text-sm text-muted">Histórico indisponível. Tente atualizar.</p> : !events.length ? <p className="mt-3 text-sm text-muted">Nenhum evento registrado.</p> : <ul className="mt-3 divide-y divide-line-soft">{events.map(event => <li key={event.id} className="trash-audit-row"><p className="text-text">{auditLabels[event.action] ?? event.action}</p><p className="text-xs text-muted">{entityLabels[event.entity] ?? event.entity} {shortId(event.entityId)} · {timestamp(event.createdAt)} · Operador: {event.actor || 'Não informado'}</p></li>)}</ul>}
    </section>
  </div>;
}

export default function Trash({ shared }) {
  const dialog = useDialog();
  const [data, setData] = useState(null);
  const [events, setEvents] = useState(null);
  const [moreAudit, setMoreAudit] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const active = useRef(true);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  useEffect(() => {
    let current = true;
    setError('');
    Promise.allSettled([api.trash(), api.audit()]).then(([trash, audit]) => {
      if (!current) return;
      setData(trash.status === 'fulfilled' ? trash.value : null);
      setEvents(audit.status === 'fulfilled' ? audit.value : null);
      setMoreAudit(audit.status === 'fulfilled' && audit.value.length === 100);
      if (trash.status === 'rejected' || audit.status === 'rejected') setError('Não foi possível carregar todos os dados da lixeira. Tente novamente.');
    });
    return () => { current = false; };
  }, [revision]);
  const run = async (target, action, mutate) => {
    setSaving(true); setError('');
    try {
      await performTrashAction(target, action, { confirm: dialog.confirm, mutate, refresh: async () => {
        await shared.refreshScope();
        if (active.current) setRevision(value => value + 1);
      } });
    } catch (problem) { if (active.current) setError(parameterError(problem)); }
    finally { if (active.current) setSaving(false); }
  };
  return <section aria-labelledby="trash-title">
    <div className="module-head"><h1 id="trash-title">Lixeira</h1><span>Recuperação e histórico</span></div>
    {error && <div role="alert" className="mb-4 inline-message inline-message--danger">{error} <button data-support-target="global-retry" type="button" className="btn text-xs" onClick={() => setRevision(value => value + 1)}>Tentar novamente</button></div>}
    {data ? <TrashContents data={data} events={events} saving={saving} moreAudit={moreAudit} onMoreAudit={async () => {
      try {
        const next = await api.audit(events.length);
        if (!active.current) return;
        if (next.length) setEvents(current => [...(current ?? []), ...next]);
        setMoreAudit(next.length === 100);
      } catch (problem) { if (active.current) setError(parameterError(problem)); }
    }} onRestore={(kind, item) => run(item.id, kind === 'clients' ? 'client' : 'contract', () => kind === 'clients' ? api.restoreClient(item.id) : api.restoreContract(item.id))} onPurge={kind => run(kind, 'purge', () => api.purgeTrash(kind))} /> : !error && <p className="inline-message inline-message--info" role="status">Carregando lixeira…</p>}
  </section>;
}

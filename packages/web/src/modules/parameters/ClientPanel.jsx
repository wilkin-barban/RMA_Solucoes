import { useState } from 'react';
import { Empty } from '../../components/State.jsx';
import { formatCnpj } from '../../api.js';

// Accent-insensitive, by name or CNPJ (auditoria final 17/12: 19 clientes sem
// busca). Exported so the reading is testable without mounting the panel.
const plain = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const filterClients = (clients, query) => {
  const wanted = plain(query).trim();
  if (!wanted) return clients ?? [];
  const digits = wanted.replace(/[^a-z0-9]/g, '');
  const phoneDigits = wanted.replace(/\D/g, '');
  return (clients ?? []).filter(client => plain(client.name).includes(wanted)
    || (digits && String(client.cnpj ?? '').replace(/[^0-9a-z]/gi, '').toLowerCase().includes(digits))
    || (phoneDigits && String(client.whatsapp ?? '').replace(/\D/g, '').includes(phoneDigits)));
};

const fieldAttrs = (error, field, alertId) => error?.field === field ? { 'aria-invalid': true, 'aria-describedby': alertId } : {};
const fieldError = (error, field, id) => error && error.field === field
  ? <span id={id} role="alert" className="mt-1 inline-message inline-message--danger">{error.message}</span>
  : null;

export default function ClientPanel({
  clients,
  clientId,
  editing,
  saving,
  creating,
  createError,
  editError,
  newName,
  newCnpj,
  newEndereco,
  newWhatsapp,
  onSelect,
  onStartEdit,
  onChangeName,
  onChangeCnpj,
  onChangeEndereco,
  onChangeWhatsapp,
  onSave,
  onCancelEdit,
  onDelete,
  onNewNameChange,
  onNewCnpjChange,
  onNewEnderecoChange,
  onNewWhatsappChange,
  onCreate
}) {
  const groups = new Map();
  for (const client of clients ?? []) {
    if (client.cnpj == null) continue;
    const key = client.cnpj.replace(/[. /-]/g, '').toUpperCase();
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(client);
  }
  const duplicates = [...groups].filter(([, group]) => group.length > 1);
  const [query, setQuery] = useState('');
  // The selected client always stays listed, so the chain above never points
  // at a row the search hid.
  const found = filterClients(clients, query);
  const visible = found.some(client => client.id === clientId) || !clientId ? found
    : [...(clients ?? []).filter(client => client.id === clientId), ...found];
  return (
    <div className="panel client-panel p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-line-soft pb-2">
        <h2 className="text-sm font-semibold text-text">Clientes</h2>
        <span className="text-xs text-muted">Selecione para gerenciar</span>
      </div>
      {duplicates.length > 0 && <div role="alert" className="mb-3 inline-message inline-message--warn">
        <p>CNPJ duplicado: confirme os dados de cada cliente e edite o CNPJ somente após decidir a correção. Nenhum dado foi alterado automaticamente.</p>
        {duplicates.map(([cnpj, group]) => <p key={cnpj}>{cnpj}: {group.map(client => `${client.name} (${client.id})`).join(', ')}</p>)}
      </div>}
      <label className="mb-3 block text-xs text-muted" htmlFor="client-search">Buscar cliente
        <input id="client-search" className="field mt-1" type="search" placeholder="Nome ou CNPJ" value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {query && <p className="mb-2 text-xs text-muted" role="status">{found.length} cliente(s) para «{query}».</p>}
      <ul className="mb-4 space-y-1.5 text-sm">
        {/* Santa Clara H7b: in each row the name owns the full width (the CNPJ already draws
            on its own line below it); the actions get their own row underneath instead of
            squeezing the name into the narrow column beside them. */}
        {visible.map(client => (
          <li
            key={client.id}
            data-support-active-row={client.id===clientId?'true':undefined}
            className={`rounded-lg border p-2.5 transition-colors ${
              client.id === clientId
                ? 'border-success-line bg-success-bg'
                : 'border-line-soft hover:bg-card-deep'
            }`}
          >
            {editing?.id === client.id ? (
              <form onSubmit={onSave} className="client-edit-form" noValidate>
                {fieldError(editError, undefined, 'client-edit-error')}
                <label className="min-w-0 text-xs text-muted" htmlFor="client-edit-name">
                  Nome do cliente
                  <input
                    id="client-edit-name" {...fieldAttrs(editError, 'name', 'client-edit-name-error')}
                    className="field mt-1"
                    required
                    maxLength={200}
                    value={editing.name}
                    onChange={event => onChangeName(event.target.value)}
                  />
                  {fieldError(editError, 'name', 'client-edit-name-error')}
                </label>
                <label className="min-w-0 text-xs text-muted" htmlFor="client-edit-cnpj">
                  CNPJ do cliente
                  <input
                    id="client-edit-cnpj" {...fieldAttrs(editError, 'cnpj', 'client-edit-cnpj-error')}
                    className="field cnpj-field mt-1"
                    name="cnpj"
                    maxLength={18}
                    placeholder="00.000.000/0000-00"
                    autoCapitalize="characters"
                    value={editing.cnpj ?? ''}
                    onChange={event => onChangeCnpj(event.target.value)}
                  />
                  {fieldError(editError, 'cnpj', 'client-edit-cnpj-error')}
                </label>
                <label className="min-w-0 text-xs text-muted" htmlFor="client-edit-endereco">
                  Endereço do cliente (opcional)
                  <input
                    id="client-edit-endereco"
                    className="field mt-1"
                    maxLength={300}
                    value={editing.endereco ?? ''}
                    onChange={event => onChangeEndereco(event.target.value)}
                  />
                </label>
                <label className="min-w-0 text-xs text-muted" htmlFor="client-edit-whatsapp">
                  WhatsApp do cliente (opcional)
                  <input
                    id="client-edit-whatsapp"
                    className="field mt-1"
                    type="tel"
                    maxLength={32}
                    placeholder="(41) 99999-9999"
                    value={editing.whatsapp ?? ''}
                    onChange={event => onChangeWhatsapp(event.target.value)}
                  />
                </label>
                <button data-support-target="parameters-save-client" className="btn btn-primary text-xs" type="submit" disabled={saving}>
                  Salvar
                </button>
                <button data-support-target="parameters-cancel-client" className="btn text-xs" type="button" disabled={saving} onClick={onCancelEdit}>
                  Cancelar
                </button>
              </form>
            ) : (
              <div className="flex flex-col gap-1">
                <button data-support-target="parameters-select-client"
                  type="button"
                  className="client-select min-w-0 w-full"
                  aria-pressed={client.id === clientId}
                  aria-label={`Selecionar ${client.name}`}
                  onClick={() => onSelect(client.id)}
                >
                  <span className="font-medium break-words text-text">{client.name}</span>
                  {client.cnpj && <span className="client-select-cnpj">{formatCnpj(client.cnpj)}</span>}
                  {client.whatsapp && <span className="client-select-detail">WhatsApp: {client.whatsapp}</span>}
                  {client.endereco && <span className="client-select-detail">{client.endereco}</span>}
                  {client.id === clientId && (
                    <span className="ml-2 inline-flex items-center rounded bg-success-bg px-1.5 py-0.5 text-xs font-semibold text-success">
                      selecionado
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1.5 self-end">
                  <button
                    className="btn text-xs"
                    type="button"
                    disabled={saving}
                    aria-label={`Editar ${client.name}`}
                    data-support-target="parameters-edit-client"
                    onClick={() => onStartEdit(client)}
                  >
                    Editar
                  </button>
                  <button data-support-explain="parameters-delete-client"
                    className="btn btn-danger text-xs"
                    type="button"
                    disabled={saving}
                    aria-label={`Excluir ${client.name}`}
                    onClick={() => onDelete(client)}
                  >
                    Excluir
                  </button>
                </div>
              </div>
            )}
          </li>
        ))}
        {clients?.length === 0 && (
          <li>
            <Empty>Nenhum cliente.</Empty>
          </li>
        )}
        {clients?.length > 0 && found.length === 0 && (
          <li><Empty>Nenhum cliente para esta busca. Limpe a busca para ver todos.</Empty></li>
        )}
      </ul>

      <form onSubmit={onCreate} className="client-create-form border-t border-line-soft pt-3" noValidate>
        {fieldError(createError, undefined, 'client-create-error')}
        <label className="min-w-0 text-xs text-muted" htmlFor="client-name">
          Nome do cliente
          <input
            id="client-name" {...fieldAttrs(createError, 'name', 'client-name-error')}
            className="field mt-1"
            required
            maxLength={200}
            value={newName}
            onChange={event => onNewNameChange(event.target.value)}
          />
          {fieldError(createError, 'name', 'client-name-error')}
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-cnpj">
          CNPJ
          <input id="client-cnpj" {...fieldAttrs(createError, 'cnpj', 'client-cnpj-error')} className="field cnpj-field mt-1" required name="cnpj" maxLength={18} placeholder="00.000.000/0000-00" autoCapitalize="characters" value={newCnpj} onChange={event => onNewCnpjChange(event.target.value)} />
          {fieldError(createError, 'cnpj', 'client-cnpj-error')}
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-endereco">
          Endereço do cliente (opcional)
          <input id="client-endereco" className="field mt-1" maxLength={300} value={newEndereco} onChange={event => onNewEnderecoChange(event.target.value)} />
        </label>
        <label className="min-w-0 text-xs text-muted" htmlFor="client-whatsapp">
          WhatsApp do cliente (opcional)
          <input id="client-whatsapp" className="field mt-1" type="tel" maxLength={32} placeholder="(41) 99999-9999" value={newWhatsapp} onChange={event => onNewWhatsappChange(event.target.value)} />
        </label>
        <button data-support-target="parameters-add-client" className="btn btn-primary" type="submit" disabled={creating}>
          {creating ? 'Salvando…' : 'Adicionar'}
        </button>
      </form>
    </div>
  );
}

import { Empty } from '../../components/State.jsx';

export default function ClientPanel({
  clients,
  clientId,
  editing,
  saving,
  creating,
  error,
  newName,
  newCnpj,
  onSelect,
  onStartEdit,
  onChangeName,
  onChangeCnpj,
  onSave,
  onCancelEdit,
  onDelete,
  onNewNameChange,
  onNewCnpjChange,
  onCreate
}) {
  const groups = new Map();
  for (const client of clients ?? []) {
    if (client.cnpj == null) continue;
    const key = client.cnpj.replace(/[. /-]/g, '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(client);
  }
  const duplicates = [...groups].filter(([, group]) => group.length > 1);
  return (
    <div className="panel p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-[#1E3D4B] pb-2">
        <h2 className="text-sm font-semibold text-[#E6EEF3]">Clientes</h2>
        <span className="text-xs text-[#9FB3BF]">Selecione para gerenciar</span>
      </div>
      {error && <p role="alert" className="mb-3 text-sm text-red-300">{error}</p>}
      {duplicates.length > 0 && <div role="alert" className="mb-3 text-sm text-amber-300">
        <p>CNPJ duplicado: confirme os dados de cada cliente e edite o CNPJ somente após decidir a correção. Nenhum dado foi alterado automaticamente.</p>
        {duplicates.map(([cnpj, group]) => <p key={cnpj}>{cnpj}: {group.map(client => `${client.name} (${client.id})`).join(', ')}</p>)}
      </div>}
      <ul className="mb-4 space-y-1.5 text-sm">
        {clients?.map(client => (
          <li
            key={client.id}
            className={`rounded-lg border p-2.5 transition-colors ${
              client.id === clientId
                ? 'border-[#3C8A6A] bg-[#122A26]'
                : 'border-[#1D3A47] hover:bg-[#132A36]'
            }`}
          >
            {editing?.id === client.id ? (
              <form onSubmit={onSave} className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 text-xs text-[#9FB3BF]" htmlFor="client-edit-name">
                  Nome do cliente
                  <input
                    id="client-edit-name"
                    className="field mt-1"
                    required
                    maxLength={200}
                    value={editing.name}
                    onChange={event => onChangeName(event.target.value)}
                  />
                </label>
                <label className="min-w-0 flex-1 text-xs text-[#9FB3BF]" htmlFor="client-edit-cnpj">
                  CNPJ do cliente
                  <input
                    id="client-edit-cnpj"
                    className="field cnpj-field mt-1"
                    name="cnpj"
                    inputMode="numeric"
                    maxLength={18}
                    placeholder="00.000.000/0000-00"
                    value={editing.cnpj ?? ''}
                    onChange={event => onChangeCnpj(event.target.value)}
                  />
                </label>
                <button className="btn btn-primary text-xs" type="submit" disabled={saving}>
                  Salvar
                </button>
                <button className="btn text-xs" type="button" disabled={saving} onClick={onCancelEdit}>
                  Cancelar
                </button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="min-w-0 flex-1 cursor-pointer"
                  onClick={() => onSelect(client.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelect(client.id);
                    }
                  }}
                >
                  <span className="font-medium break-words text-[#E6EEF3]">{client.name}</span>
                  {client.id === clientId && (
                    <span className="ml-2 inline-flex items-center rounded bg-[#1B4332] px-1.5 py-0.5 text-[10px] font-semibold text-[#8ED9B6]">
                      selecionado
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    className="btn text-xs"
                    type="button"
                    disabled={saving}
                    aria-label={`Editar ${client.name}`}
                    onClick={() => onStartEdit(client)}
                  >
                    Editar
                  </button>
                  <button
                    className="btn text-xs"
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
      </ul>

      <form onSubmit={onCreate} className="grid items-end gap-2 border-t border-[#1D3A47] pt-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex-1 text-xs text-[#9FB3BF]" htmlFor="client-name">
          Nome do cliente
          <input
            id="client-name"
            className="field mt-1"
            required
            maxLength={200}
            value={newName}
            onChange={event => onNewNameChange(event.target.value)}
          />
        </label>
        <label className="min-w-0 text-xs text-[#9FB3BF]" htmlFor="client-cnpj">
          CNPJ
          <input id="client-cnpj" className="field cnpj-field mt-1" required name="cnpj" inputMode="numeric" maxLength={18} placeholder="00.000.000/0000-00" value={newCnpj} onChange={event => onNewCnpjChange(event.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={creating}>
          {creating ? 'Salvando…' : 'Adicionar'}
        </button>
      </form>
    </div>
  );
}

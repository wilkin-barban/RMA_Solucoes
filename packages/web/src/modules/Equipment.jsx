import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const categories = [['flow', 'Linha / Flow'], ['fria', 'Refrigeração'], ['other', 'Outros']];

export default function Equipment({ shared }) {
  const { clientId, refreshScope } = shared;
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('all');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('flow');
  const [error, setError] = useErrorState();

  const load = () => api.equipments(clientId).then(setItems).catch(problem => setError(problem.message));
  useEffect(() => { if (clientId) { setItems(null); setError(''); load(); } }, [clientId]);

  async function create(event) {
    event.preventDefault();
    setError('');
    try { await api.createEquipment({ clientId, name, category }); setName(''); await load(); refreshScope(); } catch (problem) { setError(problem.message); }
  }
  async function remove(id) {
    setError('');
    try { await api.deleteEquipment(id); await load(); } catch (problem) { setError(problem.message); }
  }

  const visible = (items ?? []).filter(item => filter === 'all' || item.category === filter);
  return (
    <section aria-labelledby="equipment-title">
      <div className="module-head">
        <h1 id="equipment-title">Equipamentos</h1>
        <div className="flex items-center gap-3">
          <span>{items ? `${items.length} na frota` : "Carregando"}</span>
          <HelpButton moduleId="equipment" />
        </div>
      </div>
      <Scope shared={shared} withMonth={false} />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtro de frota">
        {[['all', 'Todas'], ...categories].map(([value, label]) => (
          <button key={value} type="button" className="btn" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      <form onSubmit={create} className="panel mb-4 flex flex-wrap items-end gap-3 p-4">
        <label className="text-xs text-[#9FB3BF]">Máquina<input className="field mt-1" required maxLength={200} value={name} onChange={event => setName(event.target.value)} /></label>
        <label className="text-xs text-[#9FB3BF]">Categoria<select className="field mt-1" value={category} onChange={event => setCategory(event.target.value)}>{categories.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <button className="btn btn-primary" type="submit">Adicionar</button>
      </form>
      {!items && !error && <Loading />}
      {items && visible.length === 0 && <Empty>Nenhum equipamento nesta frota.</Empty>}
      {visible.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map(item => (
            <article key={item.id} className="panel flex items-start justify-between gap-3 p-4">
              <div><h2 className="text-sm font-semibold">{item.name}</h2><p className="mt-1 text-xs text-[#9FB3BF]">{categories.find(([value]) => value === item.category)?.[1] ?? item.category}</p></div>
              <button type="button" className="btn" onClick={() => remove(item.id)} aria-label={`Remover ${item.name}`}>Remover</button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

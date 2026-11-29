import { useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';

const categories = [
  { value: 'flow', label: 'Linha / Flow', hint: 'Produção e embalagem', icon: 'flow' },
  { value: 'fria', label: 'Refrigeração', hint: 'Câmaras e frios', icon: 'snow' },
  { value: 'other', label: 'Outros', hint: 'Apoio e utilidades', icon: 'box' }
];
const labelFor = value => categories.find(category => category.value === value)?.label ?? value;

function CategoryIcon({ category }) {
  if (category === 'flow') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17h18M5 17V9h14v8M8 9V6h8v3M9 13h6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (category === 'fria') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 7l14 10M19 7L5 17M9 4l3 3 3-3M9 20l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function Equipment({ shared }) {
  const { clientId, refreshScope } = shared;
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('all');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('flow');
  const [error, setError] = useErrorState();
  const loadToken = useRef(0);

  const load = () => {
    const token = ++loadToken.current;
    return api.equipments(clientId).then(data => { if (token === loadToken.current) setItems(data); }).catch(problem => { if (token === loadToken.current) setError(parameterError(problem)); });
  };
  useEffect(() => {
    let alive = true;
    if (!clientId) { loadToken.current += 1; setItems(null); setError(''); return () => { alive = false; }; }
    setItems(null); setError(''); load();
    return () => { alive = false; loadToken.current += 1; };
  }, [clientId]);

  async function create(event) {
    event.preventDefault();
    setError('');
    try { await api.createEquipment({ clientId, name, category }); setName(''); await load(); refreshScope(); } catch (problem) { setError(parameterError(problem)); }
  }
  async function remove(id) {
    setError('');
    try { await api.deleteEquipment(id); await load(); } catch (problem) { setError(parameterError(problem)); }
  }

  const fleet = items ?? [];
  const extraCategories = [...new Set(fleet.map(item => item.category))].filter(value => !categories.some(category => category.value === value)).map(value => ({ value, label: value, hint: 'Categoria existente', icon: 'box' }));
  const filters = [{ value: 'all', label: 'Todas', hint: 'Frota completa' }, ...categories, ...extraCategories];
  const countFor = value => value === 'all' ? fleet.length : fleet.filter(item => item.category === value).length;
  const visible = fleet.filter(item => filter === 'all' || item.category === filter);

  return (
    <section aria-labelledby="equipment-title">
      <div className="module-head">
        <h1 id="equipment-title">Equipamentos</h1>
        <div className="flex items-center gap-3">
          <span>{items ? `${items.length} ${items.length === 1 ? 'máquina na frota' : 'máquinas na frota'}` : 'Carregando'}</span>
          <HelpButton moduleId="equipment" />
        </div>
      </div>
      <Scope shared={shared} withMonth={false} />
      <aside className="equipment-note mb-4" aria-label="Como os equipamentos entram no cálculo">
        <span className="equipment-note-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 10v6M12 7v.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span>
        <div>
          <h2 className="text-sm font-semibold">Como o equipamento entra no cálculo</h2>
          <p className="mt-1 text-xs text-[#CFE0E9]">O equipamento identifica <strong>onde</strong> o serviço foi feito. Ele não altera o valor da visita.</p>
          <ul className="equipment-note-list">
            <li>O valor vem do contrato: vigência, horas, refeições e feriado.</li>
            <li>Marcar a máquina em Lançamentos vincula o atendimento ao ativo e preserva o histórico.</li>
            <li>Equipamento sem lançamento não gera cobrança; máquina com histórico não pode ser excluída.</li>
          </ul>
        </div>
      </aside>
      <div className="equipment-filters mb-4" role="group" aria-label="Filtrar frota">
        {filters.map(option => (
          <button key={option.value} type="button" className="equipment-filter" aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}>
            <span className="equipment-filter-count tabular">{countFor(option.value)}</span>
            <span className="equipment-filter-label">{option.label}</span>
            <span className="equipment-filter-hint">{option.hint}</span>
          </button>
        ))}
      </div>
      <form onSubmit={create} className="panel equipment-form mb-4">
        <div className="equipment-form-copy">
          <h2 className="text-sm font-semibold">Adicionar equipamento</h2>
          <p className="mt-1 text-xs text-[#9FB3BF]">A máquina fica disponível para seleção nos lançamentos deste cliente.</p>
        </div>
        <div className="equipment-form-fields">
          <label className="text-xs text-[#9FB3BF]">Máquina<input className="field mt-1" required maxLength="200" placeholder="Ex.: Forno Turbo 1" value={name} onChange={event => setName(event.target.value)} /></label>
          <label className="text-xs text-[#9FB3BF]">Categoria<select className="field mt-1" value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <button className="btn btn-primary" type="submit">Adicionar à frota</button>
        </div>
      </form>
      {!items && !error && <Loading />}
      {items && visible.length === 0 && <Empty>Nenhum equipamento {filter === 'all' ? 'na frota' : `em ${labelFor(filter)}`}. Adicione uma máquina acima para começar.</Empty>}
      {visible.length > 0 && (
        <div className="equipment-grid">
          {visible.map(item => (
            <article key={item.id} className="panel equipment-card">
              <div className="equipment-card-main">
                <span className={`equipment-category equipment-category--${item.category}`}><CategoryIcon category={item.category} /></span>
                <div className="equipment-card-copy">
                  <h2 className="text-sm font-semibold">{item.name}</h2>
                  <p className="mt-1 text-xs text-[#9FB3BF]">{labelFor(item.category)}</p>
                </div>
              </div>
              <button type="button" className="equipment-remove" onClick={() => remove(item.id)} aria-label={`Remover ${item.name}`}>
                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

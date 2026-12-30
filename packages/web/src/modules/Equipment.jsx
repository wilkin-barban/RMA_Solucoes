import { useEffect, useRef, useState } from 'react';
import { api, parameterError } from '../api.js';
import { brl, dateBR, hours } from '../format.js';
import { PhotoViewer } from './Entries.jsx';
import { buildPhotoPreview } from '../photoPreview.js';
import Scope from '../components/Scope.jsx';
import { Loading, Empty } from '../components/State.jsx';
import { useDialog, useErrorState } from '../components/DialogProvider.jsx';
import { HelpButton } from '../components/HelpDialog.jsx';
import { contractLabel as contractLabelText } from './parameters/contractLabel.js';

const categories = [
  { value: 'flow', label: 'Linha / Flow', hint: 'Produção e embalagem', icon: 'flow' },
  { value: 'fria', label: 'Refrigeração', hint: 'Câmaras e frios', icon: 'snow' },
  { value: 'other', label: 'Outros', hint: 'Apoio e utilidades', icon: 'box' }
];
const labelFor = value => categories.find(category => category.value === value)?.label ?? value;
const sortOptions = [
  { value: 'recent', label: 'Última visita' },
  { value: 'visits', label: 'Mais visitas' },
  { value: 'name', label: 'Nome' },
  { value: 'category', label: 'Categoria' }
];

function CategoryIcon({ category }) {
  if (category === 'flow') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 17h18M5 17V9h14v8M8 9V6h8v3M9 13h6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  if (category === 'fria') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v18M5 7l14 10M19 7L5 17M9 4l3 3 3-3M9 20l3-3 3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

const usageOf = item => item?.usage ?? (item?.visits ? { visits: item.visits.length, lastVisit: item.visits[0]?.date ?? null, contractIds: [...new Set(item.visits.map(visit => visit.contractId))] } : { visits: 0, lastVisit: null, contractIds: [] });

function UsageSummary({ usage }) {
  return <div className="equipment-facts">
    <div><span>Visitas</span><strong className="tabular">{usage.visits}</strong></div>
    <div><span>Última visita</span><strong className="tabular">{usage.lastVisit ? dateBR(usage.lastVisit) : 'Sem histórico'}</strong></div>
    <div><span>Contratos no histórico</span><strong>{usage.contractIds.length} {usage.contractIds.length === 1 ? 'contrato' : 'contratos'}</strong></div>
  </div>;
}

// H20: the history used to show ~28 px unlabelled thumbnails, so the photographic evidence of an
// equipment could not be reviewed from there. Each photo is now a readable, labelled trigger that
// opens the same enlarged viewer the parts panel uses, and the part cost the history already
// carries travels with it.
function PartPhotoThumb({ partId, photo, partName, costCents }) {
  const [url, setUrl] = useState('');
  const [thumb, setThumb] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true, objectUrl;
    setUrl(''); setThumb(''); setFailed(false);
    api.partPhoto(partId, photo.id).then(response => response.blob()).then(async blob => {
      const preview = await buildPhotoPreview(blob);
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setThumb(preview); setUrl(objectUrl);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [partId, photo.id]);
  const side = photo.kind === 'BEFORE' ? 'Antes' : 'Depois';
  const cost = Number.isFinite(costCents) ? brl(costCents) : null;
  const detail = [partName, cost].filter(Boolean).join(' · ');
  if (failed) return <span className="equipment-part-photo-fallback" title="Foto indisponível">—</span>;
  return <PhotoViewer
    label={`Foto ${side.toLowerCase()} de ${detail}`}
    note={`${side}${cost ? ` · ${cost}` : ''}`}
    url={url}
    thumbnailUrl={thumb}
    thumbnailClassName="equipment-part-photo"
    triggerClassName="equipment-part-photo-trigger"
    placeholderClassName="equipment-part-photo-fallback"
  />;
}

export default function Equipment({ shared }) {
  const { clientId, refreshScope, refreshData, contracts, clients, openModule } = shared;
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState('all');
  const [contractFilter, setContractFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('recent');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('flow');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [partHistory, setPartHistory] = useState(null);
  const [partHistoryError, setPartHistoryError] = useState('');
  const [detailBusy, setDetailBusy] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [editForm, setEditForm] = useState(null);
  const [editNotice, setEditNotice] = useState('');
  // B3 (auditoria 2026-12): create/edit refusals (above all the duplicate-name
  // 409) read inline beside their own form; load and delete keep the modal.
  const [createError, setCreateError] = useState('');
  const [editError, setEditError] = useState('');
  const [error, setError] = useErrorState();
  const dialog = useDialog();
  const loadToken = useRef(0);
  const editRevision = useRef(0);

  const load = () => {
    const token = ++loadToken.current;
    return api.equipments(clientId).then(data => { if (token === loadToken.current) setItems(data); }).catch(problem => { if (token === loadToken.current) setError(parameterError(problem)); });
  };
  useEffect(() => {
    let alive = true;
    if (!clientId) { loadToken.current += 1; setItems(null); setSelectedId(null); setError(''); return () => { alive = false; }; }
    setItems(null); setSelectedId(null); setDetail(null); setEditForm(null); setName(''); setSearch(''); setContractFilter('all'); setError(''); load();
    return () => { alive = false; loadToken.current += 1; };
  }, [clientId]);

  useEffect(() => {
    let alive = true;
    if (!selectedId) { setDetail(null); setDetailError(''); return () => { alive = false; }; }
    const revision = editRevision.current;
    setDetailBusy(true); setDetailError('');
    api.equipmentUsage(selectedId).then(data => {
      if (!alive) return;
      setDetail(data);
      // The operator may type while the usage loads; only an untouched form adopts the
      // response, so a late reply cannot erase edits made after selecting the machine.
      if (editRevision.current === revision) setEditForm({ name: data.name, category: data.category });
    }).catch(problem => { if (alive) setDetailError(parameterError(problem)); }).finally(() => { if (alive) setDetailBusy(false); });
    return () => { alive = false; };
  }, [selectedId]);

  useEffect(() => {
    let alive = true;
    setPartHistory(null); setPartHistoryError('');
    if (selectedId) api.equipmentParts(selectedId).then(data => { if (alive) setPartHistory(data); }).catch(problem => { if (alive) setPartHistoryError(parameterError(problem)); });
    return () => { alive = false; };
  }, [selectedId]);

  async function create(event) {
    event.preventDefault();
    setError(''); setCreateError('');
    try {
      const created = await api.createEquipment({ clientId, name, category });
      setName(''); await load(); refreshScope(); refreshData?.();
      if (created?.id) setSelectedId(created.id);
    } catch (problem) { setCreateError(parameterError(problem)); }
  }

  async function update(event) {
    event.preventDefault();
    if (!selectedId || !editForm) return;
    setError(''); setEditError('');
    try {
      const updated = await api.updateEquipment(selectedId, { clientId, name: editForm.name, category: editForm.category });
      editRevision.current += 1;
      setDetail(previous => previous ? { ...previous, ...updated } : previous);
      setEditForm({ name: updated.name, category: updated.category });
      setEditNotice('Equipamento atualizado.');
      await load();
    } catch (problem) { setEditError(parameterError(problem)); }
  }

  async function remove(item) {
    // No trash for equipment yet (a migration decision still pending): the dialog says exactly
    // what happens instead of borrowing the client/contract promise (auditoria 17/12, H8).
    if (!await dialog.confirm(`Excluir ${item.name} da frota? A exclusão é permanente: o equipamento não vai para a Lixeira e não pode ser restaurado. Só é possível excluir equipamento sem lançamentos vinculados.`, 'Excluir equipamento')) return;
    setError('');
    try {
      await api.deleteEquipment(item.id);
      if (selectedId === item.id) setSelectedId(null);
      await load(); refreshData?.();
    } catch (problem) { setError(parameterError(problem)); }
  }

  function select(item) {
    editRevision.current += 1;
    setSelectedId(item.id);
    setEditForm({ name: item.name, category: item.category });
    setEditNotice(''); setEditError('');
  }

  function resetEdit() {
    const saved = detail ?? selected;
    if (!saved) return;
    const changed = editForm && (editForm.name !== saved.name || editForm.category !== saved.category);
    editRevision.current += 1;
    setEditForm({ name: saved.name, category: saved.category });
    setEditNotice(changed ? 'Campos restaurados.' : 'Nenhuma alteração pendente.');
  }

  const fleet = items ?? [];
  const clientContracts = contracts.filter(contract => contract.clientId === clientId);
  // The one contract label (Santa Clara review, 29/12/2026): the vigência span tells two
  // contracts of the same modality apart; the old per-position numbering («Contrato 1 · …») did not.
  const contractLabel = id => {
    const contract = clientContracts.find(item => item.id === id);
    if (!contract) return 'Contrato removido';
    return contractLabelText(contract);
  };
  const extraCategories = [...new Set(fleet.map(item => item.category))].filter(value => !categories.some(categoryItem => categoryItem.value === value)).map(value => ({ value, label: value, hint: 'Categoria existente', icon: 'box' }));
  const filters = [{ value: 'all', label: 'Todas', hint: 'Frota completa' }, ...categories, ...extraCategories];
  const countFor = value => value === 'all' ? fleet.length : fleet.filter(item => item.category === value).length;
  const filtered = fleet
    .filter(item => filter === 'all' || item.category === filter)
    .filter(item => contractFilter === 'all' || usageOf(item).contractIds.includes(contractFilter))
    .filter(item => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()))
    .sort((a, b) => {
      if (sort === 'visits') return usageOf(b).visits - usageOf(a).visits || a.name.localeCompare(b.name);
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'category') return labelFor(a.category).localeCompare(labelFor(b.category)) || a.name.localeCompare(b.name);
      return (usageOf(b).lastVisit ?? '').localeCompare(usageOf(a).lastVisit ?? '') || a.name.localeCompare(b.name);
    });
  const selected = fleet.find(item => item.id === selectedId) ?? null;
  const clientName = clients.find(client => client.id === clientId)?.name;
  // H46: the header counted the whole fleet while the grid showed the filtered result, so a
  // filter with zero matches still claimed "1 máquina". The header now counts exactly what the
  // grid shows — zero included — and the total comes back when the filters are cleared.
  const shownCount = filtered.length;

  return (
    <section aria-labelledby="equipment-title">
      <div className="module-head">
        <h1 id="equipment-title">Equipamentos</h1>
        <div className="flex items-center gap-3">
          <span>{items ? `${shownCount} ${shownCount === 1 ? 'máquina' : 'máquinas'}` : 'Carregando'} · {clientName ?? 'sem cliente'}</span>
          <HelpButton moduleId="equipment" />
        </div>
      </div>
      <Scope shared={shared} withMonth={false} withContract={false} />
      <aside className="equipment-note mb-4" aria-label="Como os equipamentos entram no cálculo">
        <span className="equipment-note-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 10v6M12 7v.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg></span>
        <div>
          <h2 className="text-sm font-semibold">A frota pertence ao cliente</h2>
          <p className="mt-1 text-xs text-soft">O equipamento identifica <strong>onde</strong> o serviço foi feito e não altera o valor da visita. O vínculo com contratos aparece nas visitas.</p>
          <ul className="equipment-note-list">
            <li>O valor vem do contrato: vigência, horas, refeições e feriado.</li>
            <li>Marcar a máquina em Lançamentos vincula o atendimento ao ativo e preserva o histórico.</li>
            <li>Equipamento sem lançamento não gera cobrança; máquina com histórico não pode ser excluída nem movida.</li>
          </ul>
        </div>
      </aside>

      <div className="equipment-toolbar mb-4">
        <label className="equipment-search">Buscar máquina<input className="field" type="search" placeholder="Nome do equipamento" value={search} onChange={event => setSearch(event.target.value)} /></label>
        <label className="text-xs text-muted">Contrato no histórico<select className="field mt-1" value={contractFilter} onChange={event => setContractFilter(event.target.value)}><option value="all">Todos os contratos</option>{clientContracts.map(contract => <option key={contract.id} value={contract.id}>{contractLabel(contract.id)}</option>)}</select></label>
        <label className="text-xs text-muted">Ordenar por<select className="field mt-1" value={sort} onChange={event => setSort(event.target.value)}>{sortOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
      </div>

      <div className="equipment-filters mb-4" role="group" aria-label="Filtrar frota">
        {filters.map(option => (
          <button data-support-target={'equipment-filter-'+(['all','flow','fria','other'].includes(option.value)?option.value:'existing')} key={option.value} type="button" className="equipment-filter" aria-pressed={filter === option.value} onClick={() => setFilter(option.value)}>
            <span className="equipment-filter-count tabular">{countFor(option.value)}</span>
            <span className="equipment-filter-label">{option.label}</span>
            <span className="equipment-filter-hint">{option.hint}</span>
          </button>
        ))}
      </div>

      <form onSubmit={create} className="panel equipment-form mb-4">
        <div className="equipment-form-copy">
          <h2 className="text-sm font-semibold">Adicionar equipamento</h2>
          <p className="mt-1 text-xs text-muted">A máquina fica disponível para seleção nos lançamentos deste cliente.</p>
        </div>
        <div className="equipment-form-fields">
          <label className="text-xs text-muted">Máquina<input className="field mt-1" required maxLength="200" placeholder="Ex.: Forno Turbo 1" value={name} onChange={event => { setCreateError(''); setName(event.target.value); }} /></label>
          <label className="text-xs text-muted">Categoria<select className="field mt-1" value={category} onChange={event => setCategory(event.target.value)}>{categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <span className="grid gap-1">
            <button data-support-target="equipment-add" className="btn btn-primary" type="submit" disabled={!name.trim()} aria-describedby={!name.trim() ? 'equipment-add-reason' : undefined}>Adicionar à frota</button>
            {!name.trim() && <span id="equipment-add-reason" className="text-xs text-muted">Informe o nome da máquina para adicionar à frota.</span>}
          </span>
        </div>
        {createError && <p className="inline-message inline-message--danger" role="alert">{createError}</p>}
      </form>

      {selected && <section className="panel equipment-detail mb-4" aria-labelledby="equipment-detail-title">
        <div className="equipment-detail-head">
          <div className="equipment-card-main">
            <span className={`equipment-category equipment-category--${selected.category}`}><CategoryIcon category={selected.category} /></span>
            <div>
              <div className="flex flex-wrap items-center gap-2"><h2 id="equipment-detail-title" className="text-sm font-semibold">{selected.name}</h2><span className={`equipment-status${usageOf(detail ?? selected).visits ? ' has-history' : ''}`}>{usageOf(detail ?? selected).visits ? 'Em uso' : 'Sem histórico'}</span></div>
              <p className="mt-1 text-xs text-muted">{labelFor(selected.category)} · edição e histórico</p>
            </div>
          </div>
          <button data-support-target="equipment-close" type="button" className="btn text-xs" onClick={() => setSelectedId(null)}>Fechar</button>
        </div>

        <UsageSummary usage={usageOf(detail ?? selected)} />

        <div className="equipment-detail-grid">
          <form id="equipment-edit-form" onSubmit={update} className="equipment-detail-section">
            <div className="equipment-section-head"><h3>Identificação</h3><span>Nome e categoria</span></div>
            <div className="equipment-edit-fields">
              <label className="text-xs text-muted">Nome<input className="field mt-1" required maxLength="200" value={editForm?.name ?? ''} onChange={event => { editRevision.current += 1; setEditNotice(''); setEditError(''); setEditForm(previous => ({ ...previous, name: event.target.value })); }} /></label>
              <label className="text-xs text-muted">Categoria<select className="field mt-1" value={editForm?.category ?? selected.category} onChange={event => { editRevision.current += 1; setEditNotice(''); setEditError(''); setEditForm(previous => ({ ...previous, category: event.target.value })); }}>{categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
            </div>
            {editError && <p className="inline-message inline-message--danger" role="alert">{editError}</p>}
          </form>

          <div className="equipment-detail-section equipment-history">
            <div className="equipment-section-head"><h3>Histórico de visitas</h3><span>{usageOf(detail ?? selected).visits} {usageOf(detail ?? selected).visits === 1 ? 'visita' : 'visitas'}</span></div>
            {detailBusy && <Loading label="Carregando histórico…" />}
            {detailError && <p className="inline-message inline-message--danger" role="alert">{detailError}</p>}
            {detail && !detailBusy && detail.visits.length === 0 && <p className="equipment-history-empty">Nenhuma visita registrada para este equipamento.</p>}
            {detail && !detailBusy && detail.visits.length > 0 && <ul className="equipment-visits">{detail.visits.map(visit => <li key={visit.id}><span><strong className="tabular">{dateBR(visit.date)}</strong> · {visit.start ?? '—'}–{visit.end ?? '—'} · {hours(visit.workedMinutes)}</span><span>{contractLabel(visit.contractId)}</span></li>)}</ul>}
          </div>
        </div>

        <section className="equipment-detail-section equipment-history" aria-label="Histórico de peças">
          <div className="equipment-section-head"><h3>Histórico de peças</h3></div>
          {partHistoryError && <p className="inline-message inline-message--danger" role="alert">{partHistoryError}</p>}
          {!partHistory && !partHistoryError && <Loading label="Carregando peças…" />}
          {partHistory?.length === 0 && <p>Nenhuma peça registrada para este equipamento.</p>}
          {partHistory?.length > 0 && <ul className="equipment-visits">{partHistory.map(part => <li key={part.id}>
            <span>{part.name} · {dateBR(part.entryDate)} · <strong className="tabular">{brl(part.costCents)}</strong></span>
            <span>{contractLabel(part.contractId)}</span>
            {part.photos?.length > 0 && <div className="equipment-part-photos">{part.photos.map(photo => <PartPhotoThumb key={photo.id} partId={part.id} photo={photo} partName={part.name} costCents={part.costCents} />)}</div>}
          </li>)}</ul>}
        </section>

        <div className="equipment-detail-footer">
          <div className="flex flex-wrap items-center gap-2">
            <button data-support-target="equipment-save" className="btn btn-primary text-xs" type="submit" form="equipment-edit-form">Salvar equipamento</button>
            <button data-support-target="equipment-undo" className="btn text-xs" type="button" onClick={resetEdit}>Desfazer alterações</button>
            {editNotice && <span className="equipment-edit-notice" role="status">{editNotice}</span>}
          </div>
          {openModule && <button data-support-target="equipment-entries" type="button" className="btn text-xs" onClick={() => openModule('entries')}>Abrir Lançamentos</button>}
        </div>
      </section>}

      {!items && !error && <Loading />}
      {items && filtered.length === 0 && <Empty>{fleet.length === 0 ? 'Nenhum equipamento na frota.' : 'Nenhum equipamento corresponde a estes filtros.'}</Empty>}
      {filtered.length > 0 && <div className="equipment-grid">
        {filtered.map(item => {
          const usage = usageOf(item);
          return <article key={item.id} data-support-active-row={selectedId===item.id?'true':undefined} className={`panel equipment-card${selectedId === item.id ? ' is-selected' : ''}`}>
            <div className="equipment-card-main">
              <span className={`equipment-category equipment-category--${item.category}`}><CategoryIcon category={item.category} /></span>
              <div className="equipment-card-copy">
                <div className="flex flex-wrap items-center gap-2"><h2 className="text-sm font-semibold">{item.name}</h2><span className={`equipment-status${usage.visits ? ' has-history' : ''}`}>{usage.visits ? 'Em uso' : 'Sem histórico'}</span></div>
                <p className="mt-1 text-xs text-muted">{labelFor(item.category)}</p>
                <p className="mt-2 text-xs text-soft">{usage.visits ? `${usage.visits} ${usage.visits === 1 ? 'visita' : 'visitas'} · última ${dateBR(usage.lastVisit)}` : 'Nenhuma visita registrada'}</p>
              </div>
            </div>
            <div className="equipment-card-actions">
              <button data-support-target="equipment-history" type="button" className="equipment-action" onClick={() => select(item)} title="Ver histórico" aria-label={`Ver histórico de ${item.name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M12 7v5l3.5 2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button data-support-target="equipment-edit" type="button" className="equipment-action" onClick={() => select(item)} title="Editar" aria-label={`Editar ${item.name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16zM13 6l4 4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
              <button data-support-target="equipment-remove" type="button" className="equipment-action equipment-action--danger" onClick={() => remove(item)} title="Eliminar" aria-label={`Remover ${item.name}`}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
            </div>
          </article>;
        })}
      </div>}
    </section>
  );
}

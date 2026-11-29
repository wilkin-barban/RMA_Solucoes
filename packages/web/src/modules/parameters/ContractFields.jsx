export default function ContractFields({ value, onChange }) {
  const retainer = value.mode === 'RETAINER_WITH_INCLUDED_VISITS';
  return (
    <>
      <label className="text-xs text-[#9FB3BF]">
        Modalidade
        <select className="field mt-1" value={value.mode} onChange={event => onChange('mode', event.target.value)}>
          <option value="HOURLY_FROM_FIRST_VISIT">Por hora desde a primeira visita</option>
          <option value="RETAINER_WITH_INCLUDED_VISITS">Abono com visitas incluídas</option>
        </select>
      </label>
      {retainer && (
        <>
          <label className="text-xs text-[#9FB3BF]">
            Visitas incluídas
            <input
              className="field mt-1 tabular"
              type="number"
              min="0"
              step="1"
              value={value.includedVisits}
              onChange={event => onChange('includedVisits', event.target.value)}
            />
          </label>
          <label className="text-xs text-[#9FB3BF]">
            Abono mensal (R$)
            <input
              className="field mt-1 tabular"
              type="number"
              min="0"
              step="0.01"
              value={value.retainer}
              onChange={event => onChange('retainer', event.target.value)}
            />
          </label>
        </>
      )}
    </>
  );
}

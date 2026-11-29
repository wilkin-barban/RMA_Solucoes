export default function ChainBanner({ activeClient, activeContract, rates }) {
  return (
    <div className="mb-5 rounded-xl border border-[#224553] bg-[#0E222D] p-3.5" aria-label="Cadeia de parametrização">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#8ED9B6]">Cadeia operacional:</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#163442] px-2.5 py-1 text-[#CFE0E9]">
            <span className="text-[11px] text-[#9FB3BF]">1. Cliente:</span>
            <strong>{activeClient ? activeClient.name : 'Nenhum'}</strong>
          </span>
          <span className="text-[#5B7E90]" aria-hidden="true">→</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#163442] px-2.5 py-1 text-[#CFE0E9]">
            <span className="text-[11px] text-[#9FB3BF]">2. Contrato:</span>
            <strong>
              {activeContract
                ? (activeContract.billingMode === 'RETAINER_WITH_INCLUDED_VISITS'
                  ? `Abono (${activeContract.includedVisits} visitas)`
                  : 'Por hora')
                : 'Nenhum'}
            </strong>
          </span>
          <span className="text-[#5B7E90]" aria-hidden="true">→</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-[#163442] px-2.5 py-1 text-[#CFE0E9]">
            <span className="text-[11px] text-[#9FB3BF]">3. Vigências:</span>
            <strong>{rates ? `${rates.length} cadastrada(s)` : '0'}</strong>
          </span>
        </div>
        <p className="text-[11px] text-[#9FB3BF]">
          Modalidade, visitas incluídas e abono pertencem ao contrato; tarifas e faixas pertencem às vigências.
        </p>
      </div>
    </div>
  );
}

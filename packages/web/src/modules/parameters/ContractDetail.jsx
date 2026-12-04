import { contractLabel, contractReference } from './contractLabel.js';

/**
 * Everything that belongs to the selected contract lives here, so a rate can never be read as a
 * global setting: the heading names the client and the contract, and the copy states the scope.
 */
export default function ContractDetail({ activeClient, activeContract, rates, children }) {
  return (
    <div className="parameters-detail" aria-label="Detalhe do contrato">
      <div className="parameters-detail-head">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-[#8ED9B6]">Contrato selecionado</p>
          <h2 className="break-words text-sm font-semibold text-[#E6EEF3]">
            {activeContract && activeClient
              ? `${contractLabel(activeContract, rates)} · ${activeClient.name}`
              : activeContract
                ? contractLabel(activeContract, rates)
                : 'Contrato'}
          </h2>
        </div>
        {activeContract && <span className="tabular shrink-0 text-[11px] text-[#9FB3BF]">contrato {contractReference(activeContract)}</span>}
      </div>
      {children}
    </div>
  );
}

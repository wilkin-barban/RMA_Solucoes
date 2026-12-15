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
          <p className="text-xs uppercase tracking-wide text-success">Contrato selecionado</p>
          <h2 className="break-words text-sm font-semibold text-text">
            {activeContract && activeClient
              ? `${contractLabel(activeContract, rates)} · ${activeClient.name}`
              : activeContract
                ? contractLabel(activeContract, rates)
                : 'Contrato'}
          </h2>
        </div>
        {activeContract && <span className="tabular shrink-0 text-xs text-muted">contrato {contractReference(activeContract)}</span>}
      </div>
      {children}
    </div>
  );
}

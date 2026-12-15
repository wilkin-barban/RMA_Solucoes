import { contractLabel } from './contractLabel.js';

export default function ChainBanner({ activeClient, activeContract, rates }) {
  return (
    <div className="mb-5 rounded-xl border border-line bg-field p-3.5" aria-label="Cadeia de parametrização">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-success">Cadeia operacional:</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-card-hover px-2.5 py-1 text-soft">
            <span className="text-xs text-muted">1. Cliente:</span>
            <strong>{activeClient ? activeClient.name : 'Nenhum'}</strong>
          </span>
          <span className="text-muted" aria-hidden="true">→</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-card-hover px-2.5 py-1 text-soft">
            <span className="text-xs text-muted">2. Contrato:</span>
            <strong>{activeContract ? contractLabel(activeContract, rates) : 'Nenhum'}</strong>
          </span>
          <span className="text-muted" aria-hidden="true">→</span>
          <span className="inline-flex items-center gap-1.5 rounded-md bg-card-hover px-2.5 py-1 text-soft">
            <span className="text-xs text-muted">Tarifas:</span>
            <strong>{rates ? `${rates.length} cadastrada(s)` : '0'}</strong>
          </span>
        </div>
        <p className="text-xs text-muted">
          Modalidade, visitas incluídas e abono pertencem ao contrato; tarifas e faixas pertencem às vigências dele.
        </p>
      </div>
    </div>
  );
}

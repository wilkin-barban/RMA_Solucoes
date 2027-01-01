/**
 * The client-wide reading of the Histórico rows (Santa Clara review, Fase 3, 29/12/2026):
 * everything the «Acumulado do cliente» panel and the filtered-history strip print, aggregated
 * in the browser from the rows `api.history` already returns for one client — no new endpoint.
 * A row's money is its frozen calculated total; a paid row counts as paid in full (the archive
 * does not expose the paid amount, and the product's own totals — the guide's examples — are
 * read the same way). Drafts never reach the history, so every row here is a real fechamento.
 */
export function summarizeClientHistory(rows) {
  const list = [...(rows ?? [])].filter(row => row && row.month);
  const totalCents = list.reduce((sum, row) => sum + (row.calculatedTotalCents ?? 0), 0);
  const paidCents = list.filter(row => row.paymentStatus === 'paid')
    .reduce((sum, row) => sum + (row.calculatedTotalCents ?? 0), 0);
  const byMonth = new Map();
  const byContract = new Map();
  for (const row of list) {
    const monthBucket = byMonth.get(row.month) ?? { month: row.month, totalCents: 0, paidCents: 0, rows: [] };
    monthBucket.totalCents += row.calculatedTotalCents ?? 0;
    if (row.paymentStatus === 'paid') monthBucket.paidCents += row.calculatedTotalCents ?? 0;
    monthBucket.rows.push(row);
    byMonth.set(row.month, monthBucket);
    const contractBucket = byContract.get(row.contractId) ?? { contractId: row.contractId, totalCents: 0, paidCents: 0, closings: 0 };
    contractBucket.totalCents += row.calculatedTotalCents ?? 0;
    if (row.paymentStatus === 'paid') contractBucket.paidCents += row.calculatedTotalCents ?? 0;
    contractBucket.closings += 1;
    byContract.set(row.contractId, contractBucket);
  }
  const months = [...byMonth.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(bucket => ({ ...bucket, pendingCents: bucket.totalCents - bucket.paidCents }));
  return {
    totalCents,
    paidCents,
    pendingCents: totalCents - paidCents,
    closings: list.length,
    parts: list.reduce((sum, row) => sum + (row.parts?.length ?? 0), 0),
    months,
    contracts: [...byContract.values()].map(bucket => ({ ...bucket, pendingCents: bucket.totalCents - bucket.paidCents })),
  };
}

/**
 * The «Evolução do cliente» chart geometry (Visão geral, 30/12/2026): one bar per month of the
 * same summary the «Acumulado do cliente» panel prints, so the two views cannot disagree to the
 * cent. Heights are proportional to the largest month; the Pago/Pendente split rides in the
 * cents themselves and the component stretches the two segments with flex, so the segments
 * always sum to the bar's total.
 */
export const EVOLUTION_MAX_BAR_PX = 130;
export function evolutionBars(summary) {
  const months = summary?.months ?? [];
  const maxCents = Math.max(...months.map(bucket => bucket.totalCents), 1);
  return months.map(bucket => ({
    month: bucket.month,
    totalCents: bucket.totalCents,
    paidCents: bucket.paidCents,
    pendingCents: bucket.pendingCents,
    heightPx: bucket.totalCents > 0 ? Math.max(3, Math.round((bucket.totalCents / maxCents) * EVOLUTION_MAX_BAR_PX)) : 0,
  }));
}

/**
 * The per-contract composition of one month of the same summary (Modelo B, Visão geral,
 * 01/01/2027): the month bucket's rows grouped by contract, so the detail under the chart
 * rebuilds — to the cent — the total printed over the month's bar. A contract with two
 * fechamentos in the month is summed once and keeps both closing states, in row order.
 * Every row here is a real fechamento: drafts never reach the history the chart reads.
 * Ordered by value, largest first, so the contract that carries the month reads first.
 */
export function monthContractBreakdown(summary, month) {
  const bucket = (summary?.months ?? []).find(item => item.month === month);
  if (!bucket) return [];
  const byContract = new Map();
  for (const row of bucket.rows ?? []) {
    const entry = byContract.get(row.contractId) ?? { contractId: row.contractId, totalCents: 0, paidCents: 0, states: [] };
    entry.totalCents += row.calculatedTotalCents ?? 0;
    if (row.paymentStatus === 'paid') entry.paidCents += row.calculatedTotalCents ?? 0;
    if (row.state && !entry.states.includes(row.state)) entry.states.push(row.state);
    byContract.set(row.contractId, entry);
  }
  return [...byContract.values()]
    .map(entry => ({ ...entry, pendingCents: entry.totalCents - entry.paidCents }))
    .sort((a, b) => b.totalCents - a.totalCents || String(a.contractId).localeCompare(String(b.contractId)));
}

/**
 * The composition of one contract's fechamento for the «Detalhe» (Visão geral,
 * 01/01/2027): the compact lines of the same month summary Fechamento prints —
 * `summarizeMonth`'s return, frozen snapshot included — never a second account.
 * A visit is counted the way the calculator leaves it: charged (BILLED outside
 * the quota), included (the fee already pays it), courtesy (sem cobrança) or an
 * absence; only charged visits carry money, because the calculator zeroes the
 * others, so visits + fee + parts rebuild the closing total to the cent. The
 * `reconciles` flag carries that identity instead of assuming it, the same
 * honesty BillingBreakdown prints when its lines disagree with the total.
 */
export function closingComposition(summary) {
  const breakdown = summary?.breakdown;
  if (!summary?.totals || !breakdown) return null;
  const visits = { charged: 0, included: 0, courtesy: 0, absence: 0 };
  let visitsCents = 0;
  for (const visit of breakdown.visits ?? []) {
    visitsCents += visit.amountCents ?? 0;
    if (visit.included) visits.included += 1;
    else if (visit.attendance === 'BILLED') visits.charged += 1;
    else if (visit.attendance === 'ABSENCE') visits.absence += 1;
    else visits.courtesy += 1;
  }
  const feeKind = breakdown.modality === 'FIXED_MONTHLY' ? 'fixed'
    : breakdown.modality === 'RETAINER_WITH_INCLUDED_VISITS' ? 'retainer' : null;
  const feeCents = feeKind === 'fixed' ? (breakdown.fixedFeeCents ?? 0)
    : feeKind === 'retainer' ? (breakdown.retainerFeeCents ?? 0) : 0;
  const partsTotalCents = summary.partsTotalCents ?? 0;
  const totalCents = summary.totals.amountCents ?? 0;
  return {
    modality: breakdown.modality ?? null,
    feeKind,
    feeCents,
    includedVisits: breakdown.includedVisits ?? 0,
    includedUsed: breakdown.includedUsed ?? 0,
    visits,
    visitsCents,
    partsCount: (summary.parts ?? []).length,
    partsTotalCents,
    totalCents,
    reconciles: feeCents + visitsCents + partsTotalCents === totalCents
  };
}

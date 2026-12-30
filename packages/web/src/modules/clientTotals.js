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

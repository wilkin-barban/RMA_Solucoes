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

/** V2-H08: the owner opens Histórico looking for the most recent payment, so the list is ordered by
 * payment date descending. A closing still waiting for payment has no date to sort by; it belongs
 * after every paid one — an unpaid month is not recent news — and keeps the month order the API
 * already returned instead of being scattered between paid rows. Two payments on the same day keep
 * that same order too: the sort is stable and never reshuffles rows it cannot tell apart. */
export const sortByPaidAtDesc = rows => [...(rows ?? [])].sort((left, right) => {
  const a = left?.paidAt ? String(left.paidAt) : '';
  const b = right?.paidAt ? String(right.paidAt) : '';
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return b.localeCompare(a);
});

/** The payment reading of a row, kept beside the order so the list and its test speak the same way. */
export const paymentReading = row => (row?.paidAt ? String(row.paidAt) : '');

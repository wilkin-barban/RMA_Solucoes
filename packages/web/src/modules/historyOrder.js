/** D4 (Santa Clara review, 29/12/2026, decision by Wilkin): the Histórico is ordered by competence
 * descending — the most recent month first — because that is the month that needs the operator's
 * attention. This replaces V2-H08 (payment date descending, unpaid months last): with a real
 * multi-contract client the unpaid current month sank to the bottom of the list, exactly where
 * nobody looks. Inside one month, paid closings come before pending ones and order by payment
 * date descending; rows the comparator cannot tell apart keep the API's order (the sort is
 * stable). */
export const sortByCompetenceDesc = rows => [...(rows ?? [])].sort((left, right) => {
  const byMonth = String(right?.month ?? '').localeCompare(String(left?.month ?? ''));
  if (byMonth !== 0) return byMonth;
  const a = left?.paidAt ? String(left.paidAt) : '';
  const b = right?.paidAt ? String(right.paidAt) : '';
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return b.localeCompare(a);
});

/** The payment reading of a row, kept beside the order so the list and its test speak the same way. */
export const paymentReading = row => (row?.paidAt ? String(row.paidAt) : '');

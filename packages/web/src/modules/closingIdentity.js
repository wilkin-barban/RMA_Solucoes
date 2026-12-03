// The identity of a closing is its row id under the contract, month and state it belongs to,
// never the object instance: a detail read that completes while a save is in flight replaces the
// row without changing which closing it is, so the successful response must still be applied.
// Leaving the scope, or a reopen/transition/payment between the save and its response, is a real
// change: the late response is dropped instead of resurrecting stale invoice data.
export function ownsClosing(current, candidate, scope = {}) {
  if (!current || !candidate || current.id !== candidate.id) return false;
  const contractId = scope.contractId ?? current.contractId;
  const month = scope.month ?? current.month;
  if (candidate.contractId && candidate.contractId !== contractId) return false;
  if (candidate.month && candidate.month !== month) return false;
  if (candidate.state && current.state !== candidate.state) return false;
  return true;
}

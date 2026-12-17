/** R3-H02: the panel keeps one selection per module. The shared scope is only the default a module
 * starts from, and the anchor cross-module navigation sets; after that, choosing a contract in one
 * module never changes another module's selection. A stored id that no longer exists falls back to
 * the shared scope instead of leaving a module pointing at a deleted contract. */
export function scopeFor(module, overrides, fallback, contracts = []) {
  const stored = overrides?.[module];
  if (!stored) return fallback;
  const contract = stored.contractId ? contracts.find(item => item.id === stored.contractId) : null;
  if (stored.contractId && !contract) return fallback;
  return { clientId: contract ? contract.clientId : stored.clientId, contractId: stored.contractId };
}

/** Select both values together: a client may have no contract yet. */
export const withClient = (overrides, module, clientId, contracts = []) => withScope(overrides, module, {
  clientId, contractId: contracts.find(contract => contract.clientId === clientId)?.id ?? ''
});

/** Choosing a contract keeps the client it belongs to. */
export const withContract = (overrides, module, scope, contractId) => ({ ...overrides, [module]: { clientId: scope.clientId, contractId } });

/** Cross-module navigation sets the destination module directly, so the module it lands on opens the
 * requested closing instead of the selection it remembered. */
export const withScope = (overrides, module, scope) => ({ ...overrides, [module]: { clientId: scope.clientId, contractId: scope.contractId } });

/** A refresh keeps only the overrides whose ids still exist, so a deleted contract never lingers. */
export const prunedOverrides = (overrides, clients, contracts) => Object.fromEntries(Object.entries(overrides ?? {}).flatMap(([module, scope]) => {
  if (scope.contractId && !contracts.some(contract => contract.id === scope.contractId)) return [];
  if (!scope.contractId && scope.clientId && !clients.some(client => client.id === scope.clientId)) return [];
  return [[module, scope]];
}));

/** The modules that display one client/contract scope. Histórico, Lixeira, Minha conta and Suporte
 * do not, so an anchor never writes a selection they would have to ignore. */
export const SCOPED_MODULES = ['overview', 'entries', 'equipment', 'parameters', 'closing'];

/** An explicit alta anchor (auditoria 17/12, H12): the client and contract just created in the
 * wizard become the selection of every scoped module, so the operator lands on the new client
 * wherever they go next. This is the one deliberate exception to R3-H02, not its reversal: manual
 * navigation afterwards still moves only the module that is open. */
export const withAnchoredScope = (overrides, scope) => ({
  ...overrides,
  ...Object.fromEntries(SCOPED_MODULES.map(module => [module, { clientId: scope.clientId, contractId: scope.contractId }]))
});

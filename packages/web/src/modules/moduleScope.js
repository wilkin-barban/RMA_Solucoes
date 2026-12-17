/** Auditoria final 17/12/2026: o painel tem UM contexto de cliente.
 *
 * Antes cada módulo guardava a própria seleção (R3-H02) e nada sobrevivia a um
 * recarregamento: o operador escolhia um cliente em Lançamentos, abria
 * Fechamento e encontrava outro cliente — ou o primeiro da lista depois de
 * recarregar — com risco real de lançar no cliente errado. A seleção manual,
 * a navegação entre módulos e a alta do assistente movem agora o mesmo
 * contexto, e ele é guardado por usuário neste navegador para a próxima
 * visita. Um id guardado que já não existe nunca é imposto: quem reconcilia
 * com as listas reais é `reconcileScope`, na leitura do escopo.
 */

/** O contexto de escolher um cliente: ele e o primeiro contrato dele (ou nenhum). */
export const clientScope = (clientId, contracts = []) => ({
  clientId, contractId: contracts.find(contract => contract.clientId === clientId)?.id ?? ''
});

/** Os módulos que mostram um cliente/contrato. Histórico, Lixeira, Minha conta
 * e Suporte não mostram, mas leem o mesmo contexto quando precisam dele. */
export const SCOPED_MODULES = ['overview', 'entries', 'equipment', 'parameters', 'closing'];

const STORAGE_PREFIX = 'rma.scope.';
const usableId = value => (typeof value === 'string' && value.length <= 200 ? value : '');
const usableMonth = value => (typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : '');

/** O contexto guardado deste usuário, ou null. Só ids e o mês viajam: nenhum
 * nome, documento ou valor é persistido no navegador. */
export function readStoredScope(storage, userId) {
  if (!storage || !userId) return null;
  let saved = null;
  try { saved = JSON.parse(storage.getItem(STORAGE_PREFIX + userId)); } catch { return null; }
  if (!saved || typeof saved !== 'object') return null;
  const scope = { clientId: usableId(saved.clientId), contractId: usableId(saved.contractId), month: usableMonth(saved.month) };
  return scope.clientId || scope.month ? scope : null;
}

/** Guarda o contexto atual deste usuário. Um contexto vazio nunca apaga o
 * guardado: a leitura inicial ainda não sabe quem é o cliente. */
export function storeScope(storage, userId, scope) {
  if (!storage || !userId || !usableId(scope?.clientId)) return;
  try {
    storage.setItem(STORAGE_PREFIX + userId, JSON.stringify({
      clientId: usableId(scope.clientId), contractId: usableId(scope.contractId), month: usableMonth(scope.month)
    }));
  } catch { /* o contexto continua valendo nesta aba */ }
}

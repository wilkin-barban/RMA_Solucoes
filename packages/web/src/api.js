const base = '/api';
const SESSION_KEY = 'rma.session.refresh';
const EXPIRES_KEY = 'rma.session.expires';
const localStore = () => {
  try { return typeof window !== 'undefined' ? window.localStorage : null; } catch { return null; }
};
const sessionStore = () => {
  try { return typeof window !== 'undefined' ? window.sessionStorage : null; } catch { return null; }
};
const readStore = (store, key) => {
  try { return store?.getItem(key) ?? null; } catch { return null; }
};
const read = key => readStore(localStore(), key) ?? readStore(sessionStore(), key) ?? null;
const storedRefresh = () => read(SESSION_KEY);
const storedExpires = () => read(EXPIRES_KEY);
const write = (store, key, value) => {
  if (!store) return false;
  try { if (value) store.setItem(key, value); else store.removeItem(key); return true; } catch { return false; }
};
const clearStoredSession = () => {
  for (const store of [localStore(), sessionStore()]) {
    write(store, SESSION_KEY, null);
    write(store, EXPIRES_KEY, null);
  }
};

let accessToken = null;
let refreshToken = storedRefresh();
let sessionExpiresAt = storedExpires();
let onExpired = () => {};

// --- Payment navigation escape registry (R4-001) ------------------------------------------
// The app-level navigation lock protects a pending or unresolved payment, but the operator must
// always be able to leave the module or sign out. Escaping records which closing was still
// locked; when that closing is opened again its payment form starts gated and only a new,
// trustable server read may release it. This registry lives outside React because the escape
// unmounts the form that owned the lock. The requirement is session scoped: it is deliberately
// kept across a sign-out of the same tab (R3-001), so only a completed verification, or a read
// that already shows the payment recorded, may settle it.
const lockedPaymentClosings = new Map();
/** closingId → normalized PIX reference of the attempt currently in flight. */
const pendingPaymentReferences = new Map();
/** closingId → normalized PIX reference of the escaped attempt waiting for a verification. */
const paymentsAwaitingVerification = new Map();
/** Closings whose requirement was already settled in this page session. */
const verifiedPaymentClosings = new Set();

const ESCAPED_PAYMENT_KEY = 'rma.payment.escaped.';
const escapedPaymentKey = closingId => `${ESCAPED_PAYMENT_KEY}${closingId}`;
/** Same normalization the form applies, so identity never depends on padding or letter case. */
export const normalizePixReference = value => (typeof value === 'string' ? value.trim().toLocaleLowerCase('pt-BR') : '');

// The requirement is mirrored in the session storage of the tab so that it survives a sign-out
// and the next sign-in. Only the closing id and the normalized PIX reference are stored: the
// amount, the payer CNPJ and the rest of the typed proof never leave the mounted form. A store
// that cannot be read is not proof that no escape was recorded, so `known: false` fails closed.
const readEscapedReference = closingId => {
  const store = sessionStore();
  if (!store) return { known: false, reference: '' };
  try {
    const raw = store.getItem(escapedPaymentKey(closingId));
    if (raw === null) return { known: true, reference: null };
    const parsed = JSON.parse(raw);
    return { known: true, reference: typeof parsed?.reference === 'string' ? parsed.reference : '' };
  } catch { return { known: false, reference: '' }; }
};
const persistEscapedReference = (closingId, reference) => {
  const store = sessionStore();
  if (!store) return false;
  try {
    store.setItem(escapedPaymentKey(closingId), JSON.stringify({ closingId, reference: normalizePixReference(reference) }));
    return true;
  } catch { return false; }
};

export function registerLockedPayment(closingId, locked) {
  if (!closingId) return;
  const count = lockedPaymentClosings.get(closingId) ?? 0;
  if (locked) lockedPaymentClosings.set(closingId, count + 1);
  else if (count > 1) lockedPaymentClosings.set(closingId, count - 1);
  else {
    lockedPaymentClosings.delete(closingId);
    pendingPaymentReferences.delete(closingId);
  }
}

/** Records which PIX reference the attempt in flight carries, without any other proof data. */
export function notePendingPaymentReference(closingId, reference) {
  if (!closingId) return;
  const normalized = normalizePixReference(reference);
  if (normalized) pendingPaymentReferences.set(closingId, normalized);
}

/** Marks every closing that is locked right now as requiring a fresh verification. */
export function escapeLockedPayments() {
  const escaped = [...lockedPaymentClosings.keys()];
  for (const closingId of escaped) {
    const reference = pendingPaymentReferences.get(closingId) ?? paymentsAwaitingVerification.get(closingId) ?? '';
    paymentsAwaitingVerification.set(closingId, reference);
    verifiedPaymentClosings.delete(closingId);
    persistEscapedReference(closingId, reference);
  }
  return escaped;
}

export function paymentVerificationRequired(closingId) {
  if (!closingId) return false;
  if (verifiedPaymentClosings.has(closingId)) return false;
  if (paymentsAwaitingVerification.has(closingId)) return true;
  const stored = readEscapedReference(closingId);
  if (!stored.known) return true;
  if (stored.reference === null) return false;
  paymentsAwaitingVerification.set(closingId, stored.reference);
  return true;
}

/** Only a usable fresh verification or a server PAID state may settle the requirement. */
export function settlePaymentVerification(closingId) {
  if (!closingId) return;
  paymentsAwaitingVerification.delete(closingId);
  verifiedPaymentClosings.add(closingId);
  write(sessionStore(), escapedPaymentKey(closingId), null);
}

export function setSession(tokens, { remember } = {}) {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
  sessionExpiresAt = tokens?.sessionExpiresAt ?? null;
  const persistent = remember ?? Boolean(readStore(localStore(), SESSION_KEY) || readStore(localStore(), EXPIRES_KEY));
  const target = persistent ? localStore() : sessionStore();
  const other = persistent ? sessionStore() : localStore();
  write(other, SESSION_KEY, null);
  write(other, EXPIRES_KEY, null);
  write(target, SESSION_KEY, null);
  write(target, EXPIRES_KEY, null);
  let destination = target;
  let stored = write(destination, SESSION_KEY, refreshToken);
  let fallback = false;
  if (!stored && persistent) {
    destination = other;
    stored = write(destination, SESSION_KEY, refreshToken);
    fallback = stored;
  }
  if (stored) write(destination, EXPIRES_KEY, sessionExpiresAt);
  return { persistent: Boolean(persistent && stored && !fallback), stored, fallback };
}
export function clearSession() {
  accessToken = null;
  refreshToken = null;
  sessionExpiresAt = null;
  // The escape requirement is session scoped, not token scoped (R3-001): signing out must never
  // erase the verification an escaped payment still owes, otherwise the next sign-in of this tab
  // would reopen the closing immediately submittable.
  lockedPaymentClosings.clear();
  pendingPaymentReferences.clear();
  clearStoredSession();
}
export function hasSession() {
  return Boolean(accessToken || refreshToken || storedRefresh());
}
export function getSessionExpiresAt() {
  return sessionExpiresAt || storedExpires();
}
export function setExpiredHandler(handler) {
  onExpired = handler;
}

async function request(path, { method = 'GET', body, retry = true, raw = false } = {}) {
  const headers = {};
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !multipart) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : multipart ? body : JSON.stringify(body) });
  if (response.status === 401 && retry && refreshToken) {
    const refreshed = await refresh();
    if (refreshed) return request(path, { method, body, retry: false, raw });
    clearSession();
    onExpired();
    throw new Error('unauthorized');
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw Object.assign(new Error(payload.error ?? `HTTP ${response.status}`), { status: response.status, payload });
  }
  if (response.status === 204) return null;
  return raw ? response : response.json();
}

let refreshPromise = null;

export function refresh() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(`${base}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken }) });
        if (!response.ok) return false;
        setSession(await response.json());
        return true;
      } catch {
        return false;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export function createLatestRequest() {
  let generation = 0;
  const run = async (promise, onSuccess, onError) => {
    const current = ++generation;
    try {
      const result = await promise;
      if (current === generation) onSuccess(result);
    } catch (error) {
      if (current === generation) onError(error);
    }
  };
  run.invalidate = () => { generation += 1; };
  return run;
}

export function createLifetimeGuard() {
  let active = true;
  return {
    activate: () => { active = true; },
    deactivate: () => { active = false; },
    run: callback => active ? callback() : undefined
  };
}

export async function deleteContractAndClearSelection(id, remove, clearSelection) {
  await remove(id);
  clearSelection(id);
}

export function completeScopeMutation(lifetime, updateLocal, refreshScope) {
  lifetime.run(updateLocal);
  return refreshScope();
}

export function createScopeRefresh(load, onFailure, onSuccess = () => {}) {
  let generation = 0;
  let active = true;
  const refresh = async (...args) => {
    if (!active) return false;
    const current = ++generation;
    try {
      const result = await load();
      if (current !== generation) return false;
      onSuccess(result);
      return true;
    } catch (error) {
      if (current === generation) onFailure(error, ...args);
      return false;
    }
  };
  refresh.invalidate = () => { generation += 1; };
  refresh.deactivate = () => { active = false; refresh.invalidate(); };
  refresh.activate = () => { active = true; };
  refresh.isActive = () => active;
  return refresh;
}

/**
 * A closed month is one rule, so it is described one way: the state that blocks the write first,
 * then the single action that unblocks it. Only the blocked surface changes between the guards.
 */
export const closedMonthMessage = what => `O mês não está em rascunho. Reabra o fechamento para ${what}.`;

export function parameterError(problem) {
  const code = problem?.payload?.error ?? problem?.message;
  if (code === 'cnpj_already_used') return typeof problem?.payload?.message === 'string' && problem.payload.message.trim() ? problem.payload.message : 'Este CNPJ já está cadastrado para outro cliente.';
  if (code === 'missing_rate_schedule' && typeof problem?.payload?.detail === 'string' && problem.payload.detail.trim()) return `O cálculo não foi concluído. ${problem.payload.detail}`;
  if (code === 'quota_shift_requires_rate' && typeof problem?.payload?.message === 'string' && problem.payload.message.trim()) {
    const detail = typeof problem.payload.detail === 'string' ? problem.payload.detail.trim() : '';
    return [problem.payload.message.trim(), detail].filter(Boolean).join(' ');
  }
  const messages = {
    contract_type_has_entries: 'Não é possível alterar o tipo do contrato porque existem lançamentos vinculados. Mantenha o tipo anterior ou crie outro contrato.',
    charge_treatment_required: 'Selecione se o atendimento está incluído na mensalidade ou é extra.',
    charge_treatment_not_supported: 'Este contrato não aceita tratamento de cobrança. Selecione um contrato fixo ou remova o tratamento.',
    contract_has_entries: 'Não é possível excluir o contrato: existem lançamentos vinculados.',
    contract_has_closings: 'Não é possível excluir o contrato: existem fechamentos ou eventos de fechamento vinculados.',
    client_has_contracts: 'Não é possível excluir o cliente: existem contratos vinculados.',
    client_has_equipments: 'Não é possível excluir o cliente: existem equipamentos vinculados.',
    equipment_has_entries: 'Este equipamento possui lançamentos vinculados e não pode ser excluído ou movido. O histórico das visitas precisa ser preservado.',
    equipment_client_mismatch: 'O equipamento selecionado não pertence ao cliente deste contrato. Atualize a seleção e tente novamente.',
    photo_limit_reached: 'Limite de 5 fotos nesta coluna atingido. Exclua uma foto antes de adicionar outra.',
    closing_closed: closedMonthMessage('alterar peças ou fotos'),
    unsupported_media_type: 'Foto inválida. Escolha uma imagem JPEG ou PNG válida.',
    file_too_large: 'A foto excede 10 MB. Escolha um arquivo menor.',
    duplicate_equipment: 'O mesmo equipamento foi selecionado mais de uma vez. Remova a duplicidade e tente novamente.',
    client_trashed: 'O contrato não foi restaurado porque seu cliente está na lixeira. Restaure o cliente primeiro e tente novamente.',
    purge_blocked: 'Não é possível esvaziar clientes que ainda possuem contratos. Esvazie os contratos primeiro.',
    duplicate_effective_from: 'A vigência não foi salva porque já existe outra com esta data de início. Escolha outra data ou edite a vigência existente.',
    closed_month_immutable: `${closedMonthMessage('alterar lançamentos ou vigências do mês')} Nenhuma alteração foi realizada: o mês continua fechado.`,
    invalid_holiday: 'A data informada não está cadastrada como feriado ativo. Desmarque "Feriado" para salvar a visita ou cadastre o feriado em Parâmetros › Feriados e tente novamente.',
    overlapping_rate_schedule: 'A vigência se sobrepõe a outra. Revise a data informada.',
    last_rate_schedule: 'A vigência não foi excluída porque é a única vigência do contrato e pode ser necessária para cobranças. Cadastre outra vigência antes de excluir.',
    coverage_gap: 'A vigência não foi alterada porque deixaria datas sem tarifa para cobrança. Ajuste o período anterior ou a data final antes de continuar.',
    pdf_generation_failed: 'Não foi possível gerar o PDF do fechamento. O fechamento continua salvo; tente novamente.',
    quota_shift_requires_rate: 'A visita mudaria a cota de uma visita posterior e não há vigência que a cubra. Cadastre uma vigência em Parâmetros › Histórico de tarifas ou registre-a como serviço sem cobrança.',
    missing_rate_schedule: 'O cálculo não foi concluído porque não há vigência de tarifas para a data da visita cobrada. Cadastre uma vigência em Parâmetros e tente novamente.',
    invalid_current_password: 'A senha atual não confere. Verifique e tente novamente.',
    email_in_use: 'Este e-mail já está em uso por outro acesso. Escolha outro e-mail.',
    password_unchanged: 'A nova senha precisa ser diferente da senha atual.',
    too_many_requests: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    invalid_mfa_code: 'Código de verificação inválido. Confira o aplicativo autenticador e tente novamente.',
    invalid_recovery_code: 'Código de recuperação inválido ou já utilizado. Confira o código ou use outro.',
    invalid_mfa_credentials: 'Senha ou código inválido. Confira os dados e tente novamente.',
    invalid_recovery_confirmation: 'Não foi possível confirmar os códigos. Gere um novo conjunto e tente novamente.',
    invalid_mfa_challenge: 'A verificação expirou. Entre novamente com sua senha.',
    mfa_already_enabled: 'A verificação em duas etapas já está ativa nesta conta.',
    mfa_not_enabled: 'A verificação em duas etapas não está ativa nesta conta.',
    mfa_setup_required: 'Inicie a configuração da verificação em duas etapas antes de confirmar o código.',
    payment_validation_required: 'Registre o pagamento pelo formulário de pagamento do fechamento.',
    invoice_required: 'Registre a fatura externa antes de registrar o pagamento. Informe número, total e data de emissão da fatura.',
    client_cnpj_required: 'Complete o CNPJ do cliente antes de registrar o pagamento. Edite o cliente em Parâmetros › Clientes.',
    client_cnpj_invalid: 'O CNPJ do cliente é inválido. Corrija o cadastro em Parâmetros › Clientes antes de registrar o pagamento.',
    payer_cnpj_mismatch: 'O CNPJ do pagador não confere com o CNPJ do cliente.',
    payment_amount_mismatch: 'O valor recebido difere do total da fatura registrada.',
    pix_reference_reused: 'Esta referência PIX já foi usada em outro pagamento. Informe uma referência única.',
    repayment_confirmation_required: 'Confirme o histórico de pagamentos anteriores antes de registrar um novo pagamento.',
    legacy_history_conflict: 'O histórico de pagamentos deste fechamento está inconsistente. Nenhuma alteração foi feita; regularize o histórico antes de tentar novamente.',
    closing_not_frozen: 'A fatura externa só pode ser registrada depois que o fechamento for enviado para conferência. Avance a situação e tente novamente.',
    paid_closing_immutable: 'A fatura de um fechamento pago não pode ser alterada. Reabra o fechamento para corrigir a fatura.',
    invalid_payment_term: 'O prazo de pagamento do contrato é inválido. Corrija o contrato antes de registrar a fatura.',
    invalid_closing_snapshot: 'O valor congelado do fechamento é inválido. Reabra o fechamento e congele o mês novamente antes de registrar a fatura.',
    closing_busy: 'O fechamento está sendo atualizado por outra operação. Tente novamente em instantes.',
    part_version_conflict: 'Esta peça foi alterada por outro operador enquanto você editava. A lista foi atualizada; revise os valores atuais antes de tentar novamente.',
    invalid_request: 'Dados inválidos. Verifique as informações preenchidas.'
  };
  return messages[code] ?? messages[problem?.message] ?? 'Não foi possível concluir a operação. Verifique os dados e tente novamente.';
}

/** Holiday mutations are keyed by date, so a stale row and a malformed edit need different fixes. */
export function holidayError(problem) {
  const code = problem?.payload?.error ?? problem?.message;
  if (code === 'not_found') return 'Este feriado não existe mais no cadastro. Atualize a lista de feriados e tente novamente.';
  if (code === 'holiday_version_conflict') return 'Este feriado foi alterado por outro operador enquanto você editava. A lista foi atualizada com os dados atuais; revise os valores atuais antes de tentar novamente.';
  if (code === 'invalid_request') return 'Confira o nome e a abrangência do feriado. A data não pode ser alterada em um feriado já cadastrado: escolha outra data somente ao cadastrar um novo.';
  return parameterError(problem);
}
/** Strict BRL entry: integer cents from a plain decimal amount, up to two fraction digits. */
export function parseAmountCents(value) {
  const text = String(value ?? '').trim();
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text.replace(',', '.')) * 100);
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null;
}

/** Local calendar date (YYYY-MM-DD); never derives the day from UTC. */
export function localIsoDate(date = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** CNPJ in formatted or 14-digit form, with valid check digits and no repeated digits. */
export function validCnpj(value) {
  const text = String(value ?? '').trim();
  if (!/^(?:\d{14}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})$/.test(text)) return false;
  const digits = text.replace(/\D/g, '');
  if (/^(\d)\1{13}$/.test(digits)) return false;
  const digit = length => {
    let weight = length - 7;
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += Number(digits[index]) * weight;
      weight -= 1;
      if (weight < 2) weight = 9;
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  return digit(12) === Number(digits[12]) && digit(13) === Number(digits[13]);
}

const centsLabel = cents => Number.isFinite(cents)
  ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
  : '';

/** Payment errors carry the exact amounts and CNPJs the human must compare against the proof. */
export function paymentError(problem) {
  const code = problem?.payload?.error ?? problem?.message;
  const payload = problem?.payload ?? {};
  if (code === 'payment_amount_mismatch' && Number.isFinite(payload.expectedCents)) {
    const provided = Number.isFinite(payload.providedCents) ? ` (informado: ${centsLabel(payload.providedCents)})` : '';
    return `O valor recebido difere do total da fatura (${centsLabel(payload.expectedCents)})${provided}. Informe o valor exato da fatura registrada.`;
  }
  if (code === 'payer_cnpj_mismatch') {
    const expected = payload.expectedCnpj ? ` (${payload.expectedCnpj})` : '';
    return `O CNPJ do pagador não confere com o CNPJ do cliente${expected}. Corrija o CNPJ informado ou o cadastro do cliente em Parâmetros › Clientes.`;
  }
  if (code === 'invalid_request' && Array.isArray(payload.issues) && payload.issues.some(issue => issue?.path?.[0] === 'payerCnpj')) {
    return 'Informe um CNPJ de pagador válido, com 14 dígitos e dígitos verificadores corretos.';
  }
  if (code === 'invalid_transition' && payload.to === 'PAID') return 'O fechamento mudou de situação e não aceita pagamento agora. Atualize o fechamento e confira a situação antes de tentar novamente.';
  if (code === 'invalid_closing_snapshot') return 'O valor congelado do fechamento é inválido. Reabra o fechamento e congele o mês novamente antes de registrar o pagamento.';
  return parameterError(problem);
}

export function validateRate(rate) {
  const date = rate.effectiveFrom;
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : new Date(NaN);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) return 'Informe uma data válida para a vigência.';
  const time = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  if (![rate.normalStart, rate.normalEnd, rate.extraEnd].every(time) || !(rate.normalStart < rate.normalEnd && rate.normalEnd < rate.extraEnd)) return 'As faixas devem seguir a ordem: início normal, fim normal e fim extra.';
  if ([rate.normal, rate.extra, rate.special].some(value => String(value).trim() === '' || !Number.isFinite(Number(value)) || Number(value) < 0 || !Number.isSafeInteger(Math.round(Number(value) * 100)))) return 'Informe valores válidos e não negativos para todas as tarifas.';
  return '';
}

export function reconcileScope(clients, contracts, clientId, contractId) {
  const selectedClient = clients.some(client => client.id === clientId) ? clientId : clients[0]?.id ?? '';
  const available = contracts.filter(contract => contract.clientId === selectedClient);
  return { clientId: selectedClient, contractId: available.some(contract => contract.id === contractId) ? contractId : available[0]?.id ?? '' };
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/auth/logout', { method: 'POST', body: { refreshToken } }),
  me: () => request('/auth/me'),
  updateProfile: body => request('/auth/me', { method: 'PUT', body }),
  changePassword: body => request('/auth/me/password', { method: 'PUT', body }),
  loginMfa: body => request('/auth/login/mfa', { method: 'POST', body, retry: false }),
  loginRecovery: body => request('/auth/login/recovery', { method: 'POST', body, retry: false }),
  mfaRecoveryCodes: body => request('/auth/mfa/recovery-codes', { method: 'POST', body }),
  mfaRecoveryConfirm: token => request('/auth/mfa/recovery-codes/confirm', { method: 'POST', body: { confirmationToken: token } }),
  mfaSetup: () => request('/auth/mfa/setup', { method: 'POST' }),
  mfaEnable: code => request('/auth/mfa/enable', { method: 'POST', body: { code } }),
  mfaDisable: body => request('/auth/mfa/disable', { method: 'POST', body }),
  clients: () => request('/clients'),
  createClient: (name, cnpj) => request('/clients', { method: 'POST', body: { name, cnpj } }),
  updateClient: (id, name, cnpj) => request(`/clients/${id}`, { method: 'PUT', body: cnpj ? { name, cnpj } : { name } }),
  deleteClient: id => request(`/clients/${id}`, { method: 'DELETE' }),
  contracts: clientId => request(`/contracts${clientId ? `?clientId=${clientId}` : ''}`),
  createContract: body => request('/contracts', { method: 'POST', body }),
  updateContract: (id, body) => request(`/contracts/${id}`, { method: 'PUT', body }),
  deleteContract: id => request(`/contracts/${id}`, { method: 'DELETE' }),
  trash: () => request('/trash'),
  restoreClient: id => request(`/clients/${id}/restore`, { method: 'POST' }),
  purgeTrash: kind => request('/trash/purge', { method: 'POST', body: { kind } }),
  audit: (offset = 0) => request(`/audit?limit=100&offset=${offset}`),
  restoreContract: id => request(`/contracts/${id}/restore`, { method: 'POST' }),
  rates: contractId => request(`/contracts/${contractId}/rates`),
  createRate: (contractId, body) => request(`/contracts/${contractId}/rates`, { method: 'POST', body }),
  updateRate: (contractId, rateId, body) => request(`/contracts/${contractId}/rates/${rateId}`, { method: 'PUT', body }),
  deleteRate: (contractId, rateId) => request(`/contracts/${contractId}/rates/${rateId}`, { method: 'DELETE' }),
  equipments: clientId => request(`/equipments${clientId ? `?clientId=${clientId}` : ''}`),
  createEquipment: body => request('/equipments', { method: 'POST', body }),
  updateEquipment: (id, body) => request(`/equipments/${id}`, { method: 'PUT', body }),
  equipmentUsage: id => request(`/equipments/${id}/usage`),
  equipmentParts: id => request(`/equipments/${id}/parts`),
  parts: entryId => request(`/parts?entryId=${encodeURIComponent(entryId)}`),
  createPart: body => request('/parts', { method: 'POST', body }),
  updatePart: (id, body) => request(`/parts/${id}`, { method: 'PUT', body }),
  deletePart: id => request(`/parts/${id}`, { method: 'DELETE' }),
  partPhotos: id => request(`/parts/${id}/photos`),
  partPhoto: (id, photoId) => request(`/parts/${id}/photos/${photoId}`, { raw: true }),
  uploadPartPhoto: (id, kind, file) => { const body = new FormData(); body.append('kind', kind); body.append('file', file); return request(`/parts/${id}/photos`, { method: 'POST', body }); },
  deletePartPhoto: (id, photoId) => request(`/parts/${id}/photos/${photoId}`, { method: 'DELETE' }),
  deleteEquipment: id => request(`/equipments/${id}`, { method: 'DELETE' }),
  holidays: () => request('/holidays'),
  createHoliday: body => request('/holidays', { method: 'POST', body }),
  setHolidayEnabled: (date, enabled, version) => request(`/holidays/${date}`, { method: 'PATCH', body: { enabled: Boolean(enabled), ...(version === undefined ? {} : { version }) } }),
  updateHoliday: (date, body) => request(`/holidays/${date}`, { method: 'PUT', body }),
  deleteHoliday: date => request(`/holidays/${date}`, { method: 'DELETE' }),
  entries: (contractId, month) => request(`/entries?contractId=${contractId}&month=${month}`),
  createEntry: body => request('/entries', { method: 'POST', body }),
  createPreview: body => request('/entries/preview', { method: 'POST', body }),
  updateEntry: (id, body) => request(`/entries/${id}`, { method: 'PUT', body }),
  deleteEntry: id => request(`/entries/${id}`, { method: 'DELETE' }),
  calculation: id => request(`/entries/${id}/calculation`),
  summary: (contractId, month) => request(`/contracts/${contractId}/months/${month}/summary`),
  history: filters => { const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== '' && value != null)); return request(`/history${query.size ? `?${query}` : ''}`); },
  closings: contractId => request(`/closings${contractId ? `?contractId=${contractId}` : ''}`),
  closing: id => request(`/closings/${id}`),
  createClosing: body => request('/closings', { method: 'POST', body }),
  registerInvoice: (id, body) => request(`/closings/${id}/invoice`, { method: 'PUT', body }),
  payClosing: (id, body) => request(`/closings/${id}/payment`, { method: 'POST', body }),
  transition: (id, to) => request(`/closings/${id}/transition`, { method: 'POST', body: { to } }),
  reopen: (id, reason) => request(`/closings/${id}/reopen`, { method: 'POST', body: { reason } }),
  closingPdf: id => request(`/closings/${id}/pdf`, { raw: true }),
  notifications: (includeDismissed = false) => request(`/notifications${includeDismissed ? '?includeDismissed=true' : ''}`),
  refreshNotifications: () => request('/notifications/refresh', { method: 'POST' }),
  dismissNotification: id => request(`/notifications/${id}/dismiss`, { method: 'PATCH' })
};

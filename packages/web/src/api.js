const base = '/api';
const SESSION_KEY = 'rma.session.refresh';
const EXPIRES_KEY = 'rma.session.expires';
const UNCONFIRMED_KEY = 'rma.session.refresh.unconfirmed';
const RETIRED_PREFIX = 'rma.session.refresh.retired.';
const LOCK_NAME = 'rma.session.refresh';
/** Resolving a store is itself fallible: a browser that exposes the property but refuses to hand over the
 * object (`SecurityError` from the getter, as in a locked-down or partitioned context) is a different fact
 * from a browser that genuinely has no such store. Only the second one lets a credential be read as absent,
 * so a refusal is reported as inaccessible and never as absence. */
const resolveStore = name => {
  try {
    if (typeof window === 'undefined') return { store: null, accessible: true };
    return { store: window[name] ?? null, accessible: true };
  } catch { return { store: null, accessible: false }; }
};
const localStore = () => resolveStore('localStorage').store;
const sessionStore = () => resolveStore('sessionStorage').store;
const readStore = (store, key) => {
  try { return store?.getItem(key) ?? null; } catch { return null; }
};
/** A read that fails is not the same fact as a read that proves nothing is there: only the second one says
 * a credential is unknown to the other clients of this origin. A property the browser refused to resolve
 * is unknown in exactly the same way, so it is never read as absence either. */
const searchStore = ({ store, accessible }, key) => {
  if (!accessible) return { readable: false, value: null };
  if (!store) return { readable: true, value: null };
  try { return { readable: true, value: store.getItem(key) ?? null }; } catch { return { readable: false, value: null }; }
};
/** Both stores, in the order a credential is looked for. `readable: false` means the browser refused the
 * property or the read, so anything below it could still hold a session this client cannot see. */
const searchSession = key => {
  const local = searchStore(resolveStore('localStorage'), key), session = searchStore(resolveStore('sessionStorage'), key);
  return { readable: local.readable && session.readable, value: local.value ?? session.value ?? null };
};
const read = key => (searchSession(key).value ?? null);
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
let unconfirmedRefresh = null;
/** Pinned provenance of the credential this tab holds. `true` means every store refused it, so it was
 * issued to this tab and to no other client: no stored login may ever be adopted in its place.
 * `null` is a reload, which has to decide from the stores. */
let memoryOnlyCredential = null;
/** Bumped by every login, rotation and sign-out: an answer that arrives afterwards is stale. */
let authGeneration = 0;

/** Stored tokens can be shared or cloned, so presenting one requires an atomic origin lock. The lock
 * is taken whenever the browser offers one: whether the credential is shared is decided inside it,
 * because that is the only value a waiter can still observe. */
const withRefreshLock = task => {
  if (!(typeof navigator !== 'undefined' && navigator.locks?.request)) return task();
  return navigator.locks.request(LOCK_NAME, () => task());
};
/** A dispatched token is retired origin-wide: a rotation is single use, so a clone that still holds the
 * token reauthenticates instead of replaying it. One key per fingerprint, never pruned: a token stays
 * retired for as long as a tab could still hold it. Only the SHA-256 fingerprint is shared, never a
 * token that was not already stored in the shared store. A refused write is a failure to guard, and
 * the caller must not dispatch. */
const fingerprint = async token => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const retiredKey = hash => `${RETIRED_PREFIX}${hash}`;
/** A guard holds this between dispatch and answer: the token is retired, its successor unknown yet. */
const RETIRED_PENDING = '1';
/** predecessor → successor of every credential this instance rotated: the proof that a stored value is
 * this session's own replacement, through that rotation or through the succession the rotating tab
 * recorded origin-wide as fingerprints; a token string alone is never evidence of identity. */
const lineage = new Map();
/** How many recorded successions a stored replacement may stand behind this tab's credential. A tab that
 * was asleep can legitimately miss several rotations, but a chain is not evidence for ever: past this
 * bound it proves nothing, so the renewal fails closed instead of walking a record that may never end. */
const MAX_SUCCESSION_HOPS = 8;
/** A stored replacement is adopted only when it is reachable from the credential this tab holds through
 * successions it can verify: the rotations of this instance in memory, then the fingerprint each rotating
 * tab recorded origin-wide. Both walks are bounded and refuse to revisit a link, so a record that loops
 * back on itself ends the proof instead of proving a cycle, and no token string is ever compared as
 * evidence — only fingerprints are. */
async function succeeds(predecessor, candidate) {
  if (!predecessor || !candidate) return false;
  for (let token = predecessor, hop = 0; token && hop < MAX_SUCCESSION_HOPS; hop += 1) {
    token = lineage.get(token);
    if (token === candidate) return true;
  }
  const shared = localStore();
  if (!shared) return false;
  try {
    const seen = new Set();
    let hash = await fingerprint(predecessor), target = null;
    for (let hop = 0; hop < MAX_SUCCESSION_HOPS; hop += 1) {
      if (seen.has(hash)) return false;
      seen.add(hash);
      const recorded = shared.getItem(retiredKey(hash));
      // A guard that still holds the pending marker has no successor yet, and nothing after it is proven.
      if (!recorded || recorded === RETIRED_PENDING) return false;
      // The candidate is only fingerprinted once a recorded successor exists to compare it against.
      if (target === null) target = await fingerprint(candidate);
      if (recorded === target) return true;
      hash = recorded;
    }
    return false;
  } catch { return false; }
}


/** The owner marker stays in the store that holds the token, so this tab can free its own attempt. */
const unconfirmedToken = () => unconfirmedRefresh ?? read(UNCONFIRMED_KEY);
const markRefreshUnconfirmed = token => { unconfirmedRefresh = token;
  return [localStore(), sessionStore()].filter(store => readStore(store, SESSION_KEY) === token).every(store => write(store, UNCONFIRMED_KEY, token)); };
const confirmRefresh = () => { unconfirmedRefresh = null; for (const store of [localStore(), sessionStore()]) write(store, UNCONFIRMED_KEY, null); };
let onExpired = () => {};
let onRefreshBlocked = () => {};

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

const sessionValues = tokens => ({ accessToken: tokens?.accessToken ?? null, refreshToken: tokens?.refreshToken ?? null, expires: tokens?.sessionExpiresAt ?? null });
/** Writes a credential, never clearing first: a store that refuses the replacement keeps the token and
 * the guard it holds. A refused write is reported as such; nothing is published here. */
const writeSession = (next, { remember } = {}) => {
  const persistent = remember ?? Boolean(readStore(localStore(), SESSION_KEY) || readStore(localStore(), EXPIRES_KEY));
  const target = persistent ? localStore() : sessionStore();
  const other = persistent ? sessionStore() : localStore();
  if (!target && !other) return { persistent: false, stored: false, fallback: false };
  let destination = target;
  let stored = write(destination, SESSION_KEY, next.refreshToken);
  let fallback = false;
  if (!stored && persistent) fallback = stored = write((destination = other), SESSION_KEY, next.refreshToken);
  if (!stored) return { persistent: false, stored: false, fallback: false };
  if (other !== destination) { write(other, SESSION_KEY, null); write(other, EXPIRES_KEY, null); }
  write(destination, EXPIRES_KEY, next.expires);
  return { persistent: Boolean(persistent && !fallback), stored, fallback };
};
export function setSession(tokens, { remember } = {}) {
  const next = sessionValues(tokens);
  const persistence = writeSession(next, { remember });
  // A rejected write is never an obstacle to signing in: the credential below is what makes the answer
  // safe, so a browser with no usable store signs in from this tab's memory. The refused write is what
  // pins its provenance: a stored login of another client can never be adopted in its place.
  return publishSession(next, persistence);
}
/** Publishes a credential to this tab, together with where it came from: a token this tab holds in
 * memory alone is never swapped for a stored login that belongs to another client. A session the browser
 * refused to store is still usable until the tab closes, and the unconfirmed marker is only lifted when
 * nothing stored can be replayed. */
function publishSession(next, persistence) {
  accessToken = next.accessToken; refreshToken = next.refreshToken; sessionExpiresAt = next.expires;
  // Only a credential every store refused is pinned as this tab's alone. A refused read is never
  // recorded here: it proves nothing about the stores, so the reload path keeps deciding from them.
  memoryOnlyCredential = next.refreshToken && !persistence.stored ? true : null;
  authGeneration += 1;
  if (persistence.stored || !storedRefresh()) confirmRefresh();
  return persistence;
}
/** A rotation only publishes an answer the browser accepted. A predecessor this tab holds in memory alone
 * has no stored counterpart to contradict, so its successor needs no write; a stored predecessor whose
 * successor could not be stored has no safe replacement (a reload would read the retired one), so memory
 * is left untouched and the caller reports the answer as unconfirmed. */
function publishRotation(tokens, memoryOnlyBefore) {
  const next = sessionValues(tokens);
  const persistence = writeSession(next);
  if (!persistence.stored && !memoryOnlyBefore) return null;
  if (refreshToken) lineage.set(refreshToken, next.refreshToken);
  return publishSession(next, persistence);
}
export function clearSession() {
  accessToken = null;
  refreshToken = null;
  sessionExpiresAt = null;
  memoryOnlyCredential = null;
  lineage.clear();
  // The escape requirement is session scoped, not token scoped (R3-001): signing out must never
  // erase the verification an escaped payment still owes, otherwise the next sign-in of this tab
  // would reopen the closing immediately submittable.
  lockedPaymentClosings.clear();
  pendingPaymentReferences.clear();
  authGeneration += 1;
  confirmRefresh();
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

/** A renewal that failed without a verdict keeps the session; the shell shows a retryable notice. */
export function setRefreshBlockedHandler(handler) {
  onRefreshBlocked = handler;
}

/** A renewal needs some credential to resolve: one this tab holds, or one the stores still hold for it. */
const recoverable = code => Object.assign(new Error(code), { status: 503, retryable: true, payload: { error: code } });
const hasCredential = () => Boolean(refreshToken || storedRefresh());
async function request(path, { method = 'GET', body, retry = true, raw = false } = {}) {
  const headers = {};
  const multipart = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !multipart) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : multipart ? body : JSON.stringify(body) });
  if (response.status === 401 && retry) {
    // A credential the last attempt left unconfirmed is unconfirmed, not unusable: the store may hold the
    // successor the same rotation confirmed elsewhere, and only the resolution inside the lock can tell
    // that proven successor from an unrelated login. That resolution never dispatches the unconfirmed
    // token and fails closed on an unclear replacement; with no credential at all there is nothing to renew.
    if (!hasCredential() && !refreshPromise) throw Object.assign(new Error('unauthorized'), { status: 401 });
    const outcome = await renewSession();
    if (outcome.ok) return request(path, { method, body, retry: false, raw });
    if (applyRefreshOutcome(outcome) !== 'ended') throw recoverable(outcome.reason === 'superseded' ? 'session_superseded' : outcome.reason === 'ambiguous' ? 'session_unconfirmed' : 'session_unreachable');
    throw Object.assign(new Error('unauthorized'), { status: 401 });
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw Object.assign(new Error(payload.error ?? `HTTP ${response.status}`), { status: response.status, payload });
  }
  if (response.status === 204) return null;
  return raw ? response : response.json();
}

const isStored = value => Boolean(value) && (readStore(localStore(), SESSION_KEY) === value || readStore(sessionStore(), SESSION_KEY) === value);

/** The credential this tab presents is memory-only when its provenance is pinned as such, or when the
 * stores could all be read and none holds a credential. A read the browser refused proves nothing, so
 * that case is never memory-only: the token may be stored and reachable by another client. */
const heldInMemoryOnly = () => {
  if (memoryOnlyCredential === true) return true;
  const stored = searchSession(SESSION_KEY);
  return stored.readable && !stored.value;
};

/** Two tabs share one refresh token, so the newest stored value may be another tab's rotation of it. Only
 * a *proven* successor is adopted: an unclear replacement would continue the request under another
 * identity, so it blocks and asks for a new sign-in. The proof awaits, so generation is re-read after. */
async function currentRefreshToken(generation) {
  const superseded = () => generation !== authGeneration ? { failure: { ok: false, reason: 'superseded', error: 'auth_changed' } } : null;
  const stored = heldInMemoryOnly() ? null : searchSession(SESSION_KEY);
  if (stored?.value && stored.value !== refreshToken && !isStored(refreshToken)) {
    const proven = await succeeds(refreshToken, stored.value);
    if (superseded()) return superseded();
    if (!proven) return { failure: { ok: false, reason: 'ambiguous', status: 0, error: 'refresh_identity_unconfirmed' } };
    lineage.set(refreshToken, stored.value);
    refreshToken = stored.value;
  }
  if (!refreshToken) return { failure: { ok: false, reason: unconfirmedToken() ? 'ambiguous' : 'invalid', error: 'missing_refresh_token' } };
  return refreshToken !== unconfirmedToken() ? { token: refreshToken } : { failure: { ok: false, reason: 'ambiguous', error: 'refresh_unconfirmed' } };
}

/** Inside the lock the token and guard are read again: a waiter adopts the rotation another client
 * confirmed and never presents a token whose previous answer was lost. */
async function refreshInsideLock(waited) {
  if (waited !== authGeneration) return { ok: false, reason: 'superseded', error: 'auth_changed' };
  const generation = authGeneration, changed = () => generation !== authGeneration ? { ok: false, reason: 'superseded', error: 'auth_changed' } : null;
  const resolved = await currentRefreshToken(generation);
  if (changed() || resolved.failure) return changed() ?? resolved.failure;
  const token = resolved.token;
  // A credential any other client of this origin can hold is never presented without the origin lock.
  // Only a credential this tab provably alone holds is exempt, which is exactly `heldInMemoryOnly`:
  // a store the browser refused to read is not proof of absence, so it fails closed.
  const stored = !heldInMemoryOnly() || isStored(token);
  if (stored && !(typeof navigator !== 'undefined' && navigator.locks?.request)) return { ok: false, reason: 'ambiguous', status: 0, error: 'refresh_uncoordinated' };
  // Prepared inside the lock and before dispatch: a clone that reaches the lock later must find the
  // token retired. A stored credential whose guard cannot be written is not sent at all, and is kept.
  const shared = stored ? localStore() : null;
  let guardKey;
  if (stored) {
    try {
      guardKey = retiredKey(await fingerprint(token));
      if (changed()) return changed();
      if (shared.getItem(guardKey) !== null) return { ok: false, reason: 'ambiguous', status: 0, error: 'refresh_guarded_elsewhere' };
      shared.setItem(guardKey, RETIRED_PENDING);
    } catch {
      return changed() ?? { ok: false, reason: 'ambiguous', status: 0, error: 'refresh_uncoordinated' };
    }
  }
  if (!markRefreshUnconfirmed(token) && stored) return { ok: false, reason: 'ambiguous', status: 0, error: 'refresh_uncoordinated' };
  if (changed()) return changed();
  let response;
  try {
    response = await fetch(`${base}/auth/refresh`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: token }) });
  } catch {
    return generation === authGeneration ? { ok: false, reason: 'ambiguous', status: 0, error: 'network_error' } : { ok: false, reason: 'superseded', error: 'auth_changed' };
  }
  // A login or sign-out that landed while this answer was pending wins: the old session is not revived.
  if (changed()) return changed();
  if (response.ok) {
    let payload;
    try { payload = await response.json(); } catch { payload = null; }
    if (changed()) return changed();
    if (![payload?.accessToken, payload?.refreshToken].every(value => typeof value === 'string' && value) || payload.refreshToken === token) return { ok: false, reason: 'ambiguous', status: response.status, error: 'invalid_response' };
    // The replacement is only adopted once the browser accepted it. A refused write leaves the retired
    // predecessor as the only credential a reload could read, so this tab keeps what it can vouch for
    // Prepared before publishing, which is synchronous and must not be separated from the check below.
    const successorHash = stored ? await fingerprint(payload.refreshToken).catch(() => null) : null;
    if (changed()) return changed();
    if (!publishRotation(payload, !stored)) return { ok: false, reason: 'ambiguous', status: response.status, error: 'refresh_uncoordinated' };
    // The retired fingerprint now holds the successor's own: that recorded succession is what lets
    // another tab adopt the answer this one confirmed.
    if (successorHash) write(shared, guardKey, successorHash);
    return { ok: true, sessionExpiresAt: payload.sessionExpiresAt ?? null };
  }
  const body = await response.json().catch(() => ({}));
  if (changed()) return changed();
  const outcome = { ok: false, status: response.status, error: body?.error ?? `HTTP ${response.status}` };
  if (outcome.status === 401 || outcome.status === 403) outcome.reason = 'invalid';
  // A timeout proves nothing about the credential: an intermediary can answer 408 after the request
  // reached the server and the rotation completed, so the guard stays and the token is never resent.
  else if (outcome.status >= 500 || outcome.status === 408 || (guardKey && !write(shared, guardKey, null))) outcome.reason = 'ambiguous';
  else { outcome.reason = 'retryable'; confirmRefresh(); }
  const retryAfter = Number(response.headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) outcome.retryAfter = retryAfter;
  return outcome;
}

function requestRefresh() {
  const waiting = authGeneration;
  return withRefreshLock(() => refreshInsideLock(waiting));
}

let refreshPromise = null;

/** One rotation at a time per tab: concurrent callers wait for the same server answer. */
export function renewSession() {
  if (!refreshPromise) refreshPromise = requestRefresh().finally(() => { refreshPromise = null; });
  return refreshPromise;
}

export async function refresh() {
  return (await renewSession()).ok;
}

/** The client session policy, in one place: `ended` only for a definitive refusal (401/403). */
let lastBlockedOutcome = null;
export function applyRefreshOutcome(outcome) {
  if (outcome?.ok) {
    lastBlockedOutcome = null;
    return 'active';
  }
  if (outcome?.reason === 'superseded') return 'active';
  if (outcome?.reason !== 'invalid') {
    // Concurrent requests share one renewal, so the operator is told once, not once per request.
    if (lastBlockedOutcome !== outcome) {
      lastBlockedOutcome = outcome;
      onRefreshBlocked(outcome);
    }
    return 'retryable';
  }
  lastBlockedOutcome = null;
  clearSession();
  onExpired(outcome);
  return 'ended';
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

/**
 * Keeps each contract's rates between scope refreshes so a save refetches only the contract whose
 * rates changed (or a new one) instead of calling `/contracts/:id/rates` for the whole portfolio.
 * A failed read is never cached: the label falls back and the next refresh retries that contract.
 */
export function createRateCache(fetchRates) {
  let epoch = 0;
  const values = new Map();
  const pending = new Map();
  const versions = new Map();
  const versionOf = id => versions.get(id) ?? 0;
  const loadOne = id => {
    if (values.has(id)) return Promise.resolve(values.get(id));
    if (pending.has(id)) return pending.get(id);
    const capturedEpoch = epoch;
    const capturedVersion = versionOf(id);
    const promise = Promise.resolve().then(() => fetchRates(id)).then(value => {
      if (epoch === capturedEpoch && versionOf(id) === capturedVersion) values.set(id, value);
      return value;
    }).finally(() => { if (pending.get(id) === promise) pending.delete(id); });
    pending.set(id, promise);
    return promise;
  };
  return {
    async load(contracts) {
      const ids = new Set(contracts.map(contract => contract.id));
      for (const id of [...values.keys()]) if (!ids.has(id)) values.delete(id);
      for (const id of [...pending.keys()]) if (!ids.has(id)) pending.delete(id);
      return Promise.all(contracts.map(async contract => {
        if (values.has(contract.id)) return { ...contract, rates: values.get(contract.id) };
        try { return { ...contract, rates: await loadOne(contract.id) }; }
        catch { return contract; }
      }));
    },
    invalidate(id) {
      versions.set(id, versionOf(id) + 1);
      values.delete(id);
      pending.delete(id);
    },
    clear() {
      epoch += 1;
      values.clear();
      pending.clear();
      versions.clear();
    }
  };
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
  if (code === 'invoice_below_calculated_total' && Number.isFinite(problem?.payload?.invoiceTotalCents) && Number.isFinite(problem?.payload?.frozenTotalCents)) {
    const label = cents => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
    return `A fatura externa (${label(problem.payload.invoiceTotalCents)}) está abaixo do total apurado (${label(problem.payload.frozenTotalCents)}) e falta valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, antes de marcar como faturado ou registrar o pagamento.`;
  }
  if (code === 'cnpj_already_used') return typeof problem?.payload?.message === 'string' && problem.payload.message.trim() ? problem.payload.message : 'Este CNPJ já está cadastrado para outro cliente.';
  if (code === 'missing_rate_schedule' && typeof problem?.payload?.detail === 'string' && problem.payload.detail.trim()) return `O cálculo não foi concluído. ${problem.payload.detail}`;
  if (code === 'quota_shift_requires_rate' && typeof problem?.payload?.message === 'string' && problem.payload.message.trim()) {
    const detail = typeof problem.payload.detail === 'string' ? problem.payload.detail.trim() : '';
    return [problem.payload.message.trim(), detail].filter(Boolean).join(' ');
  }
  if (code === 'equipment_name_duplicated' && typeof problem?.payload?.message === 'string' && problem.payload.message.trim()) return problem.payload.message.trim();
  if (code === 'duplicate_visit' && typeof problem?.payload?.message === 'string' && problem.payload.message.trim()) {
    const detail = typeof problem.payload.detail === 'string' ? problem.payload.detail.trim() : '';
    return [problem.payload.message.trim(), detail].filter(Boolean).join(' ');
  }
  if (code === 'equal_start_end' && typeof problem?.payload?.message === 'string' && problem.payload.message.trim()) {
    const detail = typeof problem.payload.detail === 'string' ? problem.payload.detail.trim() : '';
    return [problem.payload.message.trim(), detail].filter(Boolean).join(' ');
  }
  const messages = {
    contract_type_has_entries: 'Não é possível alterar o tipo do contrato porque existem lançamentos vinculados. Mantenha o tipo anterior ou crie outro contrato.',
    charge_treatment_required: 'Selecione se o atendimento está incluído na mensalidade ou é extra.',
    charge_treatment_not_supported: 'Este contrato não aceita tratamento de cobrança. Selecione um contrato fixo ou remova o tratamento.',
    entry_has_parts: 'Este lançamento possui peças vinculadas e não foi excluído. Abra Peças neste lançamento, exclua as peças e tente excluir o lançamento novamente.',
    contract_has_entries: 'Não é possível excluir o contrato: existem lançamentos vinculados.',
    contract_has_closings: 'Não é possível excluir o contrato: existem fechamentos ou eventos de fechamento vinculados.',
    client_has_contracts: 'Não é possível excluir o cliente: existem contratos vinculados.',
    client_has_equipments: 'Não é possível excluir o cliente: existem equipamentos vinculados.',
    equipment_has_entries: 'Este equipamento possui lançamentos vinculados e não pode ser excluído ou movido. O histórico das visitas precisa ser preservado.',
    equipment_client_mismatch: 'O equipamento selecionado não pertence ao cliente deste contrato. Atualize a seleção e tente novamente.',
    equipment_not_linked: 'O equipamento selecionado não está vinculado a este lançamento. Atualize a seleção e tente novamente.',
    contract_client_mismatch: 'O lançamento não pode ser movido para um contrato de outro cliente. Escolha um contrato do mesmo cliente e tente novamente.',
    photo_limit_reached: 'Limite de 5 fotos nesta coluna atingido. Exclua uma foto antes de adicionar outra.',
    closing_closed: closedMonthMessage('alterar peças ou fotos'),
    unsupported_media_type: 'Foto inválida. Escolha uma imagem JPEG ou PNG válida.',
    file_too_large: 'A foto excede 10 MB. Escolha um arquivo menor.',
    duplicate_equipment: 'O mesmo equipamento foi selecionado mais de uma vez. Remova a duplicidade e tente novamente.',
    client_trashed: 'O contrato não foi restaurado porque seu cliente está na lixeira. Restaure o cliente primeiro e tente novamente.',
    purge_blocked: 'Não é possível esvaziar clientes que ainda possuem contratos em uso. Mova os contratos para a lixeira primeiro.',
    // R4-H04: an unexpected purge failure names the action and what happened to the data, never
    // the old catch-all that left the operator guessing whether anything had been deleted.
    purge_failed: 'Não foi possível esvaziar a lixeira. Nada foi removido; tente novamente.',
    session_unreachable: 'O servidor não renovou a sessão agora. Sua sessão continua salva; tente novamente.',
    session_unconfirmed: 'A renovação da sessão não foi confirmada pelo servidor. Entre novamente para continuar.',
    session_superseded: 'Sua sessão mudou durante a operação. Repita a ação para continuar com a sessão atual.',
    duplicate_effective_from: 'A vigência não foi salva porque já existe outra com esta data de início. Escolha outra data ou edite a vigência existente.',
    closed_month_immutable: `${closedMonthMessage('alterar lançamentos ou vigências do mês')} Nenhuma alteração foi realizada: o mês continua fechado.`,
    invalid_holiday: 'A data informada não está cadastrada como feriado ativo. Desmarque "Feriado" para salvar a visita ou cadastre o feriado em Parâmetros › Feriados e tente novamente.',
    overlapping_rate_schedule: 'A vigência se sobrepõe a outra. Revise a data informada.',
    last_rate_schedule: 'A vigência não foi excluída porque é a única vigência do contrato e pode ser necessária para cobranças. Cadastre outra vigência antes de excluir.',
    coverage_gap: 'A vigência não foi alterada porque deixaria datas sem tarifa para cobrança. Ajuste o período anterior ou a data final antes de continuar.',
    pdf_generation_failed: 'Não foi possível gerar o PDF do fechamento. O fechamento continua salvo; tente novamente.',
    quota_shift_requires_rate: 'A visita mudaria a cota de uma visita posterior e não há vigência que a cubra. Cadastre uma vigência em Parâmetros › Histórico de tarifas ou registre-a como serviço sem cobrança.',
    duplicate_visit: 'Já existe uma visita com a mesma data, o mesmo horário e o mesmo tipo. Confira a lista de lançamentos do mês: se foi um lançamento repetido, edite a visita existente.',
    equal_start_end: 'O início e o fim da visita são o mesmo horário. Uma visita com início igual ao fim não tem duração para calcular: corrija o horário de fim. Se o atendimento cruza a meia-noite, o fim é o horário do dia seguinte.',
    missing_rate_schedule: 'O cálculo não foi concluído porque não há vigência de tarifas para a data da visita cobrada. Cadastre uma vigência em Parâmetros e tente novamente.',
    invalid_current_password: 'A senha atual não confere. Verifique e tente novamente.',
    email_in_use: 'Este e-mail já está em uso por outro acesso. Escolha outro e-mail.',
    password_unchanged: 'A nova senha precisa ser diferente da senha atual.',
    too_many_requests: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
    invalid_mfa_code: 'Código de verificação inválido. Confira o aplicativo autenticador e tente novamente.',
    invalid_recovery_code: 'Código de recuperação inválido ou já utilizado. Confira o código ou use outro.',
    invalid_mfa_credentials: 'Senha ou código inválido. Confira os dados e tente novamente.',
    invalid_reset_code: 'Código inválido. Verifique o código e tente novamente.',
    invalid_reset_token: 'Este pedido de redefinição expirou ou é inválido. Comece novamente.',
    device_key_not_found: 'Dispositivo não encontrado. A lista foi atualizada.',
    invalid_recovery_confirmation: 'Não foi possível confirmar os códigos. Gere um novo conjunto e tente novamente.',
    invalid_mfa_challenge: 'A verificação expirou. Entre novamente com sua senha.',
    mfa_already_enabled: 'A verificação em duas etapas já está ativa nesta conta.',
    mfa_not_enabled: 'A verificação em duas etapas não está ativa nesta conta.',
    mfa_setup_required: 'Inicie a configuração da verificação em duas etapas antes de confirmar o código.',
    payment_validation_required: 'Registre o pagamento pelo formulário de pagamento do fechamento.',
    invoice_required: 'Registre a fatura externa antes de registrar o pagamento. Informe número, total e data de emissão da fatura.',
    invoice_below_calculated_total: 'A fatura externa está abaixo do total apurado e falta valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, antes de marcar como faturado ou registrar o pagamento.',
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

/** Stored CNPJ form: punctuation removed, letters uppercased (12 alphanumeric positions + 2 check digits). */
export function normalizeCnpj(value) {
  return String(value ?? '').replace(/[. /-]/g, '').toUpperCase();
}

/** CNPJ for display: `12ABC34501DE35` reads `12.ABC.345/01DE-35`; anything else is shown as stored. */
export function formatCnpj(value) {
  const positions = normalizeCnpj(value);
  return /^[0-9A-Z]{12}\d{2}$/.test(positions)
    ? `${positions.slice(0, 2)}.${positions.slice(2, 5)}.${positions.slice(5, 8)}/${positions.slice(8, 12)}-${positions.slice(12)}`
    : String(value ?? '');
}

/** CNPJ alfanumérico (IN RFB 2.229/2024): 12 posições com dígitos ou letras e 2 dígitos
 * verificadores numéricos, com ou sem pontuação. O valor de cada posição é o código
 * ASCII menos 48, então o CNPJ numérico antigo confere pela mesma conta. */
export function validCnpj(value) {
  const text = String(value ?? '').trim().toUpperCase();
  // Punctuation placement is presentation: a misgrouped mask that was accepted
  // before still reads as the same 14 positions once punctuation is removed.
  if (!/^[0-9A-Z./ -]+$/.test(text) || !/^[0-9A-Z]{12}\d{2}$/.test(normalizeCnpj(text))) return false;
  const positions = normalizeCnpj(text);
  if (/^([0-9A-Z])\1{11}\d{2}$/.test(positions)) return false;
  const digit = length => {
    let weight = length - 7;
    let sum = 0;
    for (let index = 0; index < length; index += 1) {
      sum += (positions.charCodeAt(index) - 48) * weight;
      weight -= 1;
      if (weight < 2) weight = 9;
    }
    const remainder = sum % 11;
    return remainder < 2 ? 0 : 11 - remainder;
  };
  return digit(12) === Number(positions[12]) && digit(13) === Number(positions[13]);
}

const centsLabel = cents => Number.isFinite(cents)
  ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
  : '';

/** Payment errors carry the exact amounts and CNPJs the human must compare against the proof. */
export function paymentError(problem) {
  const code = problem?.payload?.error ?? problem?.message;
  const payload = problem?.payload ?? {};
  if (code === 'invoice_below_calculated_total' && Number.isFinite(payload.invoiceTotalCents) && Number.isFinite(payload.frozenTotalCents)) {
    return `A fatura externa (${centsLabel(payload.invoiceTotalCents)}) está abaixo do total apurado (${centsLabel(payload.frozenTotalCents)}) e falta valor a cobrar. Corrija ou reemita a fatura, ou reabra o fechamento para corrigir o cálculo, antes de marcar como faturado ou registrar o pagamento.`;
  }
  if (code === 'payment_amount_mismatch' && Number.isFinite(payload.expectedCents)) {
    const provided = Number.isFinite(payload.providedCents) ? ` (informado: ${centsLabel(payload.providedCents)})` : '';
    return `O valor recebido difere do total da fatura (${centsLabel(payload.expectedCents)})${provided}. Informe o valor exato da fatura registrada.`;
  }
  if (code === 'payer_cnpj_mismatch') {
    const expected = payload.expectedCnpj ? ` (${payload.expectedCnpj})` : '';
    return `O CNPJ do pagador não confere com o CNPJ do cliente${expected}. Corrija o CNPJ informado ou o cadastro do cliente em Parâmetros › Clientes.`;
  }
  if (code === 'invalid_request' && Array.isArray(payload.issues) && payload.issues.some(issue => issue?.path?.[0] === 'payerCnpj')) {
    return 'Informe um CNPJ de pagador válido: 12 posições com dígitos ou letras e os 2 dígitos verificadores numéricos corretos.';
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
  appLatestRelease: () => request('/app/latest-release'),
  supportStatus: () => request('/support/status'),
  supportGuide: () => request('/support/guide', { raw: true }),
  supportHelp: module => request('/support/help/' + encodeURIComponent(module)),
  supportOperational: scope => request('/support/operational?' + new URLSearchParams(scope)),
  supportRadar: () => request('/support/radar'),
  supportNotices: () => request('/support/notices'),
  supportCandidate: body => request('/support/candidate', { method: 'POST', body, retry: false }),
  supportTest: body => request('/support/candidate/test', { method: 'POST', body, retry: false }),
  supportCancel: () => request('/support/candidate', { method: 'DELETE', retry: false }),
  supportSave: body => request('/support/config', { method: 'PUT', body, retry: false }),
  supportRemove: body => request('/support/config', { method: 'DELETE', body, retry: false }),
  supportEnabled: body => request('/support/enabled', { method: 'PUT', body, retry: false }),
  supportConversation: body => request('/support/conversation', { method: 'POST', body, retry: false }),
  supportConversationClose: () => request('/support/conversation', { method: 'DELETE', retry: false }),
  supportAsk: body => request('/support/ask', { method: 'POST', body, retry: false }),
  supportPrompt: () => request('/support/prompt'),
  supportPromptSave: body => request('/support/prompt', { method: 'PUT', body, retry: false }),
  supportPromptTest: body => request('/support/prompt/test', { method: 'POST', body, retry: false }),
  supportPromptHistory: () => request('/support/prompt/history'),
  supportPromptRestore: body => request('/support/prompt/restore', { method: 'POST', body, retry: false }),
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password }, retry: false }),
  // The sign-out closes the session this tab holds, so it is never renewed: `retry: false` keeps the
  // 401 path from rotating a credential the caller has already discarded locally (R3-001).
  logout: () => request('/auth/logout', { method: 'POST', body: { refreshToken }, retry: false }),
  me: options => request('/auth/me', options),
  sessions: () => request('/auth/sessions'),
  revokeSession: id => request(`/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  updateProfile: body => request('/auth/me', { method: 'PUT', body }),
  changePassword: body => request('/auth/me/password', { method: 'PUT', body }),
  loginMfa: body => request('/auth/login/mfa', { method: 'POST', body, retry: false }),
  loginRecovery: body => request('/auth/login/recovery', { method: 'POST', body, retry: false }),
  passwordResetVerify: (email, code) => request('/auth/password-reset/verify', { method: 'POST', body: { email, code }, retry: false }),
  passwordReset: body => request('/auth/password-reset', { method: 'POST', body, retry: false }),
  deviceKeys: () => request('/auth/device-keys'),
  revokeDeviceKey: (id, currentPassword) => request(`/auth/device-keys/${encodeURIComponent(id)}`, { method: 'DELETE', body: { currentPassword } }),
  mfaRecoveryCodes: body => request('/auth/mfa/recovery-codes', { method: 'POST', body }),
  mfaRecoveryConfirm: token => request('/auth/mfa/recovery-codes/confirm', { method: 'POST', body: { confirmationToken: token } }),
  mfaSetup: () => request('/auth/mfa/setup', { method: 'POST' }),
  mfaEnable: code => request('/auth/mfa/enable', { method: 'POST', body: { code } }),
  mfaDisable: body => request('/auth/mfa/disable', { method: 'POST', body }),
  clients: () => request('/clients'),
  checkClientCnpj: cnpj => request('/clients/cnpj-check', { method: 'POST', body: { cnpj } }),
  // Santa Clara D2: the optional contact fields travel only when the caller knows
  // them — create sends them when filled; update always sends the form's current
  // text ('' clears on the server) but omits a field the loaded client never had.
  createClient: (name, cnpj, endereco, whatsapp) => request('/clients', { method: 'POST', body: { name, cnpj, ...(endereco ? { endereco } : {}), ...(whatsapp ? { whatsapp } : {}) } }),
  updateClient: (id, name, cnpj, endereco, whatsapp) => request(`/clients/${id}`, { method: 'PUT', body: { name, ...(cnpj ? { cnpj } : {}), ...(endereco !== undefined ? { endereco } : {}), ...(whatsapp !== undefined ? { whatsapp } : {}) } }),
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
  entryAttachment: (entryId, attachmentId) => request(`/entries/${entryId}/attachments/${attachmentId}`, { raw: true }),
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

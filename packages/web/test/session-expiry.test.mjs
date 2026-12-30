import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Window } from 'happy-dom';
import { build } from 'esbuild';
import { api, clearSession, hasSession, renewSession, setExpiredHandler, setRefreshBlockedHandler, setSession } from '../src/api.js';

const window = new Window({ url: 'http://localhost/app/' });
Object.assign(globalThis, {
  window,
  document: window.document,
  HTMLElement: window.HTMLElement,
  HTMLInputElement: window.HTMLInputElement,
  Event: window.Event,
  Node: window.Node,
  getComputedStyle: window.getComputedStyle.bind(window),
  requestAnimationFrame: callback => setTimeout(callback, 0),
  IS_REACT_ACT_ENVIRONMENT: true
});
const require = createRequire(import.meta.url);
const React = require('react');
const { act } = React;
// The shell is exercised through its public render tree: the real sidebar, header, API client and
// login screen. The tests never reach into internals; they only drive what an operator can drive.
const bundle = await build({
  stdin: {
    contents: "import { createRoot } from 'react-dom/client'; import { DialogProvider } from './packages/web/src/components/DialogProvider.jsx'; import App from './packages/web/src/App.jsx'; import { setSession } from './packages/web/src/api.js'; export { createRoot, DialogProvider, App, setSession };",
    resolveDir: process.cwd(),
    sourcefile: 'session-expiry-entry.jsx',
    loader: 'jsx'
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'cjs',
  jsx: 'automatic',
  define: { 'import.meta.env.BASE_URL': '"/app/"' },
  external: ['react', 'react/*', 'react-dom', 'react-dom/*']
});
const shellModule = { exports: {} };
new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, shellModule, shellModule.exports);
const { createRoot, DialogProvider, App, setSession: setShellSession } = shellModule.exports;

const tick = () => new Promise(resolve => setTimeout(resolve, 0));
const settle = async (times = 8) => { for (let index = 0; index < times; index += 1) await act(async () => { await tick(); }); };
// Under a loaded suite the bootstrap may need more than a fixed number of ticks. Mount waits until
// the rendered output stops changing instead of counting ticks, so every screen (shell, login,
// profile retry) is covered without naming it.
const settleUntilStable = async ({ timeout = 3000, minimum = 8 } = {}) => {
  const deadline = Date.now() + timeout;
  let previous = null, stable = 0, ticks = 0;
  // At least the eight ticks the suite relied on before, and then two quiet snapshots: a screen can
  // pause while a promise resolves ("Restaurando sessão…"), so stability alone is not enough.
  while (Date.now() < deadline && (ticks < minimum || stable < 2)) {
    const current = document.body.innerHTML;
    stable = current === previous ? stable + 1 : 0;
    previous = current;
    ticks += 1;
    await act(async () => { await tick(); });
  }
};
const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const type = (input, value) => {
  assert.ok(input, 'the input must exist before typing');
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
};
const submit = async form => {
  assert.ok(form, 'the form must exist');
  await act(async () => { form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })); await tick(); });
};
const click = async element => {
  assert.ok(element, 'the element must exist');
  await act(async () => { element.click(); await tick(); });
};
const buttonByText = (container, text) => [...container.querySelectorAll('button')].find(button => button.textContent.trim() === text);
// The module rail is a set of buttons, so navigation is driven the way an operator drives it.
const railButton = (container, label) => [...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => button.textContent.trim() === label);

const user = { name: 'Ronaldo QA', email: 'qa@example.com' };
const client = { id: 'c1', name: 'Padaria Central', cnpj: '11222333000181' };
const contract = { id: 'ct1', clientId: 'c1', billingMode: 'HOURLY_FROM_FIRST_VISIT' };
const summary = {
  totals: { normalMinutes: 60, extraMinutes: 0, specialMinutes: 0, totalMinutes: 60, amountCents: 20000 },
  breakdown: { modality: 'HOURLY_FROM_FIRST_VISIT', visits: [] },
  entries: [], state: 'BILLED', clientName: client.name
};

// The API of the whole shell: session restore, scope lists, notifications and the login that starts
// a new session. Every switch here stands for a real server answer, never for an app internal.
function sessionServer({ sessionExpiresAt, loginExpiresAt } = {}) {
  const calls = [];
  const state = { refreshStatus: 0, refreshError: 'temporary_unavailable', rejectAccess: false, accessIndex: 1 };
  const issue = extra => {
    state.accessIndex += 1;
    return {
      accessToken: `access-${state.accessIndex}`,
      refreshToken: `refresh-${state.accessIndex}`,
      user,
      sessionExpiresAt: (extra ?? sessionExpiresAt) ?? new Date(Date.now() + 3_600_000).toISOString()
    };
  };
  const authorized = options => {
    const auth = options.headers?.authorization;
    if (!auth) return false;
    return !(state.rejectAccess && auth === `Bearer access-${state.accessIndex}`);
  };
  const fetchStub = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    calls.push({ url, method, authorization: options.headers?.authorization, body: options.body ? JSON.parse(options.body) : null });
    if (url === '/api/auth/refresh') return state.refreshStatus ? reply({ error: state.refreshError }, state.refreshStatus) : reply(issue());
    if (url === '/api/auth/login') return reply(issue(loginExpiresAt));
    if (url === '/api/auth/logout') return reply({ success: true });
    if (!authorized(options)) return reply({ error: 'unauthorized' }, 401);
    if (url === '/api/auth/me') return reply(user);
    if (url === '/api/clients') return reply([client]);
    if (url === '/api/contracts') return reply([contract]);
    if (url.endsWith('/summary')) return reply(summary);
    if (url === '/api/notifications/refresh') return reply({ refreshed: 0 });
    if (url.startsWith('/api/notifications')) return reply([]);
    if (url === '/api/holidays') return reply([]);
    return reply({ error: 'not_found' }, 404);
  };
  return {
    calls,
    state,
    fetchStub,
    refreshCalls: () => calls.filter(call => call.url === '/api/auth/refresh'),
    loginCalls: () => calls.filter(call => call.url === '/api/auth/login'),
    storedRefresh: () => window.sessionStorage.getItem('rma.session.refresh')
  };
}

// A deterministic origin-wide lock: one holder at a time, FIFO, no timers. It stands for the browser
// Web Locks the app requires for a persisted token; tests that need its absence remove it.
const installLocks = () => {
  let tail = Promise.resolve();
  const registry = { request: (name, task) => { const run = tail.then(() => task()); tail = run.then(() => {}, () => {}); return run; } };
  Object.defineProperty(globalThis.navigator, 'locks', { value: registry, configurable: true });
  return registry;
};
let lockRegistry = installLocks();
/** A crashed tab: its in-flight attempt and its lock disappear; storage and its guard remain. */
const crashTab = () => { lockRegistry = installLocks(); };
// Shadowing with `undefined`, never `delete`: Node 24 exposes a native `navigator.locks`
// on the prototype, so deleting the fake installed above would un-shadow the real
// LockManager and the "no lock" tests would silently run with one (R8-H06).
const withoutLocks = async run => {
  Object.defineProperty(globalThis.navigator, 'locks', { value: undefined, configurable: true });
  try { return await run(); } finally { lockRegistry = installLocks(); }
};

/** Every asynchronous step this file waits for is an event, never a guess about how many turns of the
 * event loop a busy machine needs to reach it. The registering code resolves the step the moment it is
 * actually performed (a request reaching the network, a credential proof being entered, a body being
 * read), so the wait ends on that event and cannot expire before it happens. The bound only turns a step
 * the client never performs into a named failure instead of a hanging suite. */
const RACE_BOUND_MS = 5000;
const pendingBarriers = new Set();
/** Closes every barrier of a test in `finally`: a failing assertion never leaves a wait behind for the next
 * test, and never turns one real failure into a timeout of the whole file. */
const closeBarriers = (...barriers) => { for (const barrier of barriers) { barrier?.settle(); pendingBarriers.delete(barrier); } };
/** The barrier is built before it is armed, so the registering code can never read `state` before the
 * declaration it closes over exists. */
const eventBarrier = (register, name, bound = RACE_BOUND_MS) => {
  const state = { name, reached: false, cancelled: false, timer: null, promise: null, release: null };
  // Armed below: `register` runs once `state` is initialized, so an immediate signal is safe too.
  state.promise = new Promise((resolve, fail) => {
    state.timer = setTimeout(() => fail(new Error(`${name} was never reached within ${bound} ms`)), bound);
    const emit = () => {
      if (state.reached) return;
      state.reached = true;
      if (state.timer) clearTimeout(state.timer);
      resolve();
    };
    state.release = emit;
    register(emit);
  });
  // A barrier whose step never happened is released explicitly; its rejection is owned here, not by node.
  state.promise.catch(() => {});
  state.settle = () => { if (state.reached || state.cancelled) return; state.cancelled = true; if (state.timer) clearTimeout(state.timer); state.release?.(); };
  pendingBarriers.add(state);
  return state;
};

/** A credential proof (a `crypto.subtle.digest`) is entered synchronously before it is asked to resolve.
 * Holding its answer open leaves the client in exactly the window these tests need to act in, and the
 * barrier below ends the wait when the client enters it — not after some number of event-loop turns. */
const holdProofs = () => {
  const real = globalThis.crypto.subtle, state = { held: [], restore: null, enter: null, release: () => {} };
  Object.defineProperty(globalThis.crypto, 'subtle', { configurable: true, value: { digest: (...args) => new Promise((done, reject) => { state.held.push(() => real.digest(...args).then(done, reject)); state.enter(); }) } });
  state.entered = eventBarrier(release => { state.enter = release; }, 'the credential proof');
  state.restore = () => { delete globalThis.crypto.subtle; closeBarriers(state.entered); };
  state.release = () => state.held.splice(0).forEach(open => open());
  return state;
};
const proofEntered = proof => proof.entered.promise;

async function renderShell() {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => { root.render(React.createElement(DialogProvider, null, React.createElement(App))); });
  await settleUntilStable();
  return { container, root };
}

const unmountShell = async (container, root) => { await act(async () => { root.unmount(); }); container.remove(); };
const shellIsOpen = container => Boolean(container.querySelector('nav[aria-label="Módulos"]'));
const loginIsOpen = container => Boolean(container.querySelector('input[type="email"]'));
const currentModule = container => container.querySelector('.rail-link[aria-current="page"]')?.textContent.trim() ?? '';

test.afterEach(() => {
  setExpiredHandler(() => {});
  setRefreshBlockedHandler(() => {});
  clearSession();
  window.localStorage.clear();
  window.sessionStorage.clear();
  // No wait, lock fake or DOM node of one test may answer inside the next (R8-H06).
  closeBarriers(...pendingBarriers);
  lockRegistry = installLocks();
  document.body.replaceChildren();
});

// --- The session policy of the API client (transient vs definitive) ---------------------------

/** The record a rotating tab leaves behind: which credential succeeded the one it retired. Both tabs of
 * these tests share the persistent store, exactly as two tabs of one browser do. */
const digest = async token => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))].map(byte => byte.toString(16).padStart(2, '0')).join('');
const recordSuccession = async (predecessor, successor) => { window.localStorage.setItem(`rma.session.refresh.retired.${await digest(predecessor)}`, await digest(successor)); };

for (const [label, answer, expected, memoryOnly] of [
  ['a lost network answer', () => { throw new TypeError('Failed to fetch'); }, 'ambiguous'],
  ['a lost answer with a memory-only token', () => { throw new TypeError('Failed to fetch'); }, 'ambiguous', true],
  ['a 5xx answer', () => reply({ error: 'internal_error' }, 503), 'ambiguous'],
  ['an incomplete token pair', () => reply({ accessToken: 'fresh' }, 200), 'ambiguous'],
  ['a 404 answer', () => reply({ error: 'invalid_refresh_token' }, 404), 'retryable'],
  ['a 404 answer with a memory-only token', () => reply({ error: 'invalid_refresh_token' }, 404), 'retryable', true],
  ['a 400 answer', () => reply({ error: 'invalid_refresh_token' }, 400), 'retryable'],
  ['an explicit 403 answer', () => reply({ error: 'invalid_refresh_token' }, 403), 'ended']
]) {
  test(`a renewal answered by ${label} is ${expected}`, async () => {
    const original = globalThis.fetch, urls = [], sent = [];
    const blocked = [];
    setRefreshBlockedHandler(outcome => blocked.push(outcome));
    globalThis.fetch = async (url, options = {}) => {
      urls.push(url);
      if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
      sent.push(JSON.parse(options.body).refreshToken);
      return sent.at(-1) === 'refresh-confirmed' ? reply({ accessToken: 'fresh', refreshToken: 'refresh-next', user }) : answer();
    };
    setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
    if (memoryOnly) { window.localStorage.clear(); window.sessionStorage.clear(); }
    try {
      if (expected === 'ended') return await assert.rejects(api.clients(), /unauthorized/, 'an explicit refusal ends the session').then(() => assert.deepEqual([hasSession(), window.sessionStorage.getItem('rma.session.refresh'), window.localStorage.getItem('rma.session.refresh')], [false, null, null], 'the session ends and clears every stored credential'));
      await assert.rejects(Promise.all([api.clients(), api.holidays()]), problem => problem?.retryable === true && problem?.status === 503, 'the caller receives a recoverable problem, not an expired session');
      const refreshes = () => urls.filter(url => url === '/api/auth/refresh').length;
      assert.deepEqual([refreshes(), blocked.length, blocked[0].reason, hasSession(), memoryOnly ? null : window.sessionStorage.getItem('rma.session.refresh')], [1, 1, expected, true, memoryOnly ? null : 'refresh-1'], 'the session and its credential are kept untouched, and the recovery is named once');
      await assert.rejects(api.clients(), problem => problem?.retryable === true);
      assert.equal(refreshes(), expected === 'retryable' ? 2 : 1, expected === 'retryable' ? 'a clean refusal rotated nothing, so the same token may be retried' : 'the same token is never presented again');
      if (expected !== 'ambiguous' || memoryOnly) return;
      const reloaded = await import(`../src/api.js?reload=${encodeURIComponent(label)}`);
      assert.equal((await reloaded.renewSession()).reason, 'ambiguous', 'a reload inherits the refusal');
      assert.deepEqual(sent, ['refresh-1'], 'the lost answer leaves exactly one attempt, ever');
      window.sessionStorage.setItem('rma.session.refresh', 'refresh-confirmed');
      await recordSuccession('refresh-1', 'refresh-confirmed');
      assert.equal((await reloaded.renewSession()).ok, true, 'a confirmed newer token is still usable');
    } finally { globalThis.fetch = original; }
  });
}

test('a 408 answer on the renewal is ambiguous and never presents the credential again', async () => {
  const original = globalThis.fetch, sent = [], blocked = [];
  setRefreshBlockedHandler(outcome => blocked.push(outcome));
  globalThis.fetch = async (url, options = {}) => {
    if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
    sent.push(JSON.parse(options.body).refreshToken);
    return reply({ error: 'request_timeout' }, 408);
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    // A timeout can be produced after the server already rotated, so it proves nothing about the credential.
    await assert.rejects(api.clients(), problem => problem?.retryable === true && problem?.status === 503, 'the caller gets a recoverable problem, never a verdict');
    assert.deepEqual([sent, window.localStorage.getItem(`rma.session.refresh.retired.${await digest('refresh-1')}`), window.sessionStorage.getItem('rma.session.refresh')], [['refresh-1'], '1', 'refresh-1'], 'the presented token stays guarded and no credential is deleted');
    assert.equal((await renewSession()).reason, 'ambiguous', 'the guarded token is never presented again');
    assert.deepEqual([sent, hasSession(), blocked.map(entry => entry.reason)], [['refresh-1'], true, ['ambiguous']], 'no second dispatch, nothing deleted, and a new sign-in is asked for once');
  } finally { globalThis.fetch = original; }
});

for (const status of [425, 429]) {
  test(`a ${status} answer on the renewal stays retryable and keeps the credential`, async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
      sent.push(JSON.parse(options.body).refreshToken);
      return reply({ error: 'too_many_requests' }, status);
    };
    setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
    try {
      assert.deepEqual([(await renewSession()).reason, sent, window.localStorage.getItem(`rma.session.refresh.retired.${await digest('refresh-1')}`), window.sessionStorage.getItem('rma.session.refresh')], ['retryable', ['refresh-1'], null, 'refresh-1'], 'a clean refusal released the guard and kept the credential');
      assert.equal((await renewSession()).reason, 'retryable', 'the same credential may still be retried');
      assert.deepEqual([sent, hasSession()], [['refresh-1', 'refresh-1'], true], 'the retry behaviour of these statuses is unchanged');
    } finally { globalThis.fetch = original; }
  });
}

test('a retry after a transient refresh failure recovers without signing in again', async () => {
  const original = globalThis.fetch;
  let fail = true;
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/refresh') return fail ? reply({ error: 'too_many_requests' }, 429) : reply({ accessToken: 'fresh', refreshToken: 'refresh-2', user, sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
    if (options.headers?.authorization === 'Bearer stale') return reply({ error: 'unauthorized' }, 401);
    if (options.headers?.authorization === 'Bearer fresh') return reply([{ id: 'c1' }]);
    return reply({ error: 'unauthorized' }, 401);
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true);
    assert.equal(hasSession(), true);
    fail = false;
    const outcome = await renewSession();
    assert.equal(outcome.ok, true, 'the retry rotates the session');
    assert.deepEqual(await api.clients(), [{ id: 'c1' }], 'the next request uses the renewed access token');
  } finally { globalThis.fetch = original; }
});

test('a definitive 401 ends the session once and clears every stored credential', async () => {
  const original = globalThis.fetch;
  const ended = [];
  setExpiredHandler(outcome => ended.push(outcome));
  globalThis.fetch = async (url) => {
    if (url === '/api/auth/refresh') return reply({ error: 'invalid_refresh_token' }, 401);
    return reply({ error: 'unauthorized' }, 401);
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  try {
    await assert.rejects(api.clients(), /unauthorized/);
    assert.equal(ended.length, 1, 'the session ends exactly once');
    assert.equal(ended[0].error, 'invalid_refresh_token', 'the reason is passed to the shell');
    assert.equal(hasSession(), false);
    assert.equal(window.sessionStorage.getItem('rma.session.refresh'), null);
    assert.equal(window.localStorage.getItem('rma.session.refresh'), null);
  } finally { globalThis.fetch = original; }
});

test('a reload while the renewal is in flight cannot present the token again', async () => {
  const original = globalThis.fetch, sent = [];
  let release, answerSent, rejected, released = false;
  // The fake answer is held open, and the wait below ends when the client actually presents the token.
  const reached = eventBarrier(done => { answerSent = done; }, 'the first refresh presentation');
  globalThis.fetch = (url, options = {}) => {
    if (url !== '/api/auth/refresh') return Promise.resolve(reply({ error: 'unauthorized' }, 401));
    sent.push(JSON.parse(options.body).refreshToken);
    // The held answer is delivered as a resolved value and rejected by the caller's own `catch`: the
    // failure belongs to the promise the test awaits, never to an unhandled rejection.
    return sent.length === 1 ? new Promise(done => { release = () => { released = true; done(Promise.reject(new TypeError('Failed to fetch'))); }; answerSent(); }) : Promise.resolve(reply({ error: 'unexpected_resend' }, 400));
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    const pending = api.clients().catch(problem => { rejected = problem; return problem; });
    await reached.promise;
    const reloaded = await import('../src/api.js?reload=pending');
    const waiting = reloaded.renewSession();
    release();
    assert.equal((await waiting).reason, 'ambiguous', 'the reload waits for the lock and then refuses the unconfirmed token');
    assert.equal((await pending).status, 503, 'the original caller gets a recoverable problem');
    assert.deepEqual(sent, ['refresh-1'], 'the in-flight token is presented exactly once');
  } finally {
    if (!released) release?.();
    closeBarriers(reached);
    // The reloaded client's own attempt is awaited here, so nothing of this test answers after it ends.
    await rejected;
    await (await import('../src/api.js?reload=pending')).renewSession().catch(() => {});
    globalThis.fetch = original;
  }
});

test('an expired eight-hour cap is never resurrected from a stored token', async () => {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url === '/api/auth/refresh') return reply({ error: 'session_expired' }, 401);
    return reply({ error: 'unauthorized' }, 401);
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() - 60_000).toISOString() });
  try {
    await assert.rejects(api.clients(), /unauthorized/);
    assert.equal(hasSession(), false, 'the capped session leaves no credential behind');
    calls.length = 0;
    await assert.rejects(api.clients(), /unauthorized/);
    assert.equal(calls.filter(url => url === '/api/auth/refresh').length, 0, 'nothing is revived without credentials');
  } finally { globalThis.fetch = original; }
});

test('another tab rotating the shared token is adopted instead of presented as reuse', async () => {
  const original = globalThis.fetch;
  const sent = [];
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: 'fresh', refreshToken: `refresh-${sent.length + 1}`, user }); }
    if (options.headers?.authorization === 'Bearer stale') return reply({ error: 'unauthorized' }, 401);
    return reply([]);
  };
  try {
    // A second tab already rotated refresh-1 into its successor and recorded the succession, which is
    // what makes the successor this session's own credential.
    const sibling = await import('../src/api.js?sibling=rotate');
    assert.equal((await sibling.renewSession()).ok, true, 'the sibling tab rotates the shared credential');
    await api.clients();
    assert.deepEqual(sent, ['refresh-1', 'refresh-2'], 'the newest stored token is the one that is rotated');
  } finally { globalThis.fetch = original; }
});

test('an unproven stored replacement blocks the renewal instead of continuing under its identity', async () => {
  const original = globalThis.fetch, sent = [], blocked = [];
  setRefreshBlockedHandler(outcome => blocked.push(outcome));
  // Any renewal is answered as a fresh login, so an adopted token would continue under that identity.
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: 'other-access', refreshToken: 'other-refresh', user }); }
    return options.headers?.authorization === 'Bearer other-access' ? reply([{ id: 'other' }]) : reply({ error: 'unauthorized' }, 401);
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' }, { remember: true });
  // Another operator signs in on this browser and replaces the persistent login, unrecorded as a successor.
  window.localStorage.setItem('rma.session.refresh', 'unrelated-login');
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true && problem?.status === 503, 'the request is not retried under the adopted identity');
    assert.deepEqual(sent, [], 'the unrelated login is never presented');
    assert.deepEqual(blocked.map(outcome => [outcome.reason, outcome.error]), [['ambiguous', 'refresh_identity_unconfirmed']], 'the unclear replacement is named and blocked');
    assert.deepEqual([hasSession(), window.localStorage.getItem('rma.session.refresh')], [true, 'unrelated-login'], 'the credential of this tab is kept and nothing of another identity is adopted');
    assert.equal((await renewSession()).error, 'refresh_identity_unconfirmed', 'the block holds while the stores keep the unrelated login');
    assert.deepEqual(sent, [], 'no renewal is ever attempted on the unproven replacement');
  } finally { globalThis.fetch = original; }
});

test('consecutive rotations of the shared credential are proven through the recorded succession', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
    sent.push(JSON.parse(options.body).refreshToken);
    return reply({ accessToken: 'access-4', refreshToken: 'refresh-4', user });
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    // Two ordinary rotations happened in another tab: refresh-1 → refresh-2 → refresh-3. Each one was
    // recorded origin-wide as a fingerprint, and the store now holds the newest credential.
    await recordSuccession('refresh-1', 'refresh-2');
    await recordSuccession('refresh-2', 'refresh-3');
    window.sessionStorage.setItem('rma.session.refresh', 'refresh-3');
    assert.equal((await renewSession()).ok, true, 'a successor two recorded rotations ahead is still this session\'s own credential');
    assert.deepEqual(sent, ['refresh-3'], 'the newest proven credential is presented once, never a retired predecessor');
  } finally { globalThis.fetch = original; }
});

test('a succession record that loops back never proves a replacement', async () => {
  const original = globalThis.fetch, urls = [];
  globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    // A corrupted record that points back at a credential already walked must end the proof, not walk it
    // forever, and must never leave a stored value looking like a proven successor.
    await recordSuccession('refresh-1', 'refresh-2');
    await recordSuccession('refresh-2', 'refresh-1');
    window.sessionStorage.setItem('rma.session.refresh', 'refresh-3');
    const outcome = await renewSession();
    assert.deepEqual([outcome.reason, urls.filter(url => url === '/api/auth/refresh')], ['ambiguous', []], 'a looping record proves nothing and nothing is dispatched');
    assert.equal(hasSession(), true, 'the credential is kept for reauthentication');
  } finally { globalThis.fetch = original; }
});

test('a login landing while the replacement is being proven supersedes the attempt, not the login', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: 'stale-next', refreshToken: 'stale-next-refresh', user }); }
    return reply({ error: 'unauthorized' }, 401);
  };
  // The proof reads the retired guard through `crypto.subtle`: holding that read open lets a login land in
  // the middle of it, the window a snapshot taken after the proof would miss.
  const proof = holdProofs();
  try {
    setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
    window.sessionStorage.setItem('rma.session.refresh', 'refresh-2');
    const pending = renewSession();
    await proofEntered(proof);
    setSession({ accessToken: 'login-access', refreshToken: 'login-refresh', user });
    proof.release();
    const outcome = await pending;
    assert.deepEqual([outcome.ok, outcome.reason], [false, 'superseded'], 'the attempt that awaited the proof is discarded, not reported as a verdict');
    assert.deepEqual([window.sessionStorage.getItem('rma.session.refresh'), sent], ['login-refresh', []], 'the newer session is intact and nothing is dispatched for the superseded one');
  } finally { proof.release(); proof.restore(); globalThis.fetch = original; }
});

test('a waiting client never presents a shared token whose previous answer was lost', async () => {
  const original = globalThis.fetch, sent = [];
  let release, answerSent, rejected;
  const reached = eventBarrier(done => { answerSent = done; }, 'the shared token presentation');
  globalThis.fetch = (url, options = {}) => {
    if (url !== '/api/auth/refresh') return Promise.resolve(reply({ error: 'unauthorized' }, 401));
    sent.push(JSON.parse(options.body).refreshToken);
    return sent.length === 1 ? new Promise(done => { release = () => done(reply({ error: 'bad_gateway' }, 502)); answerSent(); }) : Promise.resolve(reply({ error: 'unexpected_resend' }, 400));
  };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    const first = api.clients().catch(problem => { rejected = problem; return problem; });
    await reached.promise;
    const other = await import('../src/api.js?reload=waiter');
    const waiting = other.renewSession();
    release();
    assert.equal((await waiting).reason, 'ambiguous', 'the waiter refuses the token the lost answer left unconfirmed');
    assert.equal((await first).status, 503, 'the first caller gets a recoverable problem');
    assert.deepEqual(sent, ['refresh-1'], 'the shared token is presented exactly once');
  } finally {
    release?.();
    closeBarriers(reached);
    await rejected;
    globalThis.fetch = original;
  }
});

test('a refused request reaches the confirmed successor of an unconfirmed credential', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url !== '/api/auth/refresh') return options.headers?.authorization === 'Bearer access-2' ? reply([{ id: 'c1' }]) : reply({ error: 'unauthorized' }, 401);
    const token = JSON.parse(options.body).refreshToken;
    sent.push(token);
    if (token === 'refresh-1') throw new TypeError('Failed to fetch');
    return reply({ accessToken: 'access-2', refreshToken: 'refresh-3', user });
  };
  setSession({ accessToken: 'stale', refreshToken: 'refresh-1' });
  try {
    // An ordinary renewal whose answer was lost: its credential stays unconfirmed and is never sent again.
    assert.equal((await renewSession()).reason, 'ambiguous');
    assert.deepEqual(sent, ['refresh-1'], 'the lost answer leaves exactly one attempt');
    // The same rotation confirmed elsewhere and stored, but not yet proven to this tab.
    window.sessionStorage.setItem('rma.session.refresh', 'refresh-2');
    await assert.rejects(api.clients(), problem => problem?.retryable === true, 'an unproven stored value still blocks the recovery instead of continuing under it');
    assert.deepEqual(sent, ['refresh-1'], 'the unproven replacement never reaches the server');
    // The rotating tab recorded the succession origin-wide, which is what makes the successor provable.
    await recordSuccession('refresh-1', 'refresh-2');
    assert.deepEqual(await api.clients(), [{ id: 'c1' }], 'the refused request recovers through the proven successor');
    assert.deepEqual(sent, ['refresh-1', 'refresh-2'], 'only the successor is presented, never the unconfirmed predecessor');
  } finally { globalThis.fetch = original; }
});

test('a waiting client adopts the confirmed rotation instead of the token it waited with', async () => {
  const original = globalThis.fetch, sent = [];
  let release, answerSent, rejected;
  const reached = eventBarrier(done => { answerSent = done; }, 'the rotatable token presentation');
  globalThis.fetch = (url, options = {}) => {
    if (url !== '/api/auth/refresh') return Promise.resolve(reply({ error: 'unauthorized' }, 401));
    const token = JSON.parse(options.body).refreshToken;
    sent.push(token);
    return token === 'refresh-1' ? new Promise(done => { release = () => done(reply({ accessToken: 'a2', refreshToken: 'refresh-2', user })); answerSent(); }) : Promise.resolve(reply({ accessToken: 'a3', refreshToken: 'refresh-3', user }));
  };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    const first = api.clients().catch(problem => { rejected = problem; return problem; });
    await reached.promise;
    const other = await import('../src/api.js?reload=adopter');
    const waiting = other.renewSession();
    release();
    assert.equal((await waiting).ok, true, 'the waiter renews from the confirmed token');
    await first;
    assert.deepEqual(sent, ['refresh-1', 'refresh-2'], 'the waiter presents the newer token, never the superseded one');
  } finally {
    release?.();
    closeBarriers(reached);
    await rejected;
    globalThis.fetch = original;
  }
});

test('a shared token without an atomic lock is never dispatched and keeps its credential', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, urls = [];
    globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
    setSession({ accessToken: 'a1', refreshToken: 'refresh-1' }, { remember: true });
    try {
      await assert.rejects(api.clients(), problem => problem?.retryable === true);
      assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, hasSession(), window.localStorage.getItem('rma.session.refresh')], [0, true, 'refresh-1'], 'nothing is dispatched and the credential stays for reauthentication');
      assert.equal((await renewSession()).reason, 'ambiguous', 'the refusal is reported as unconfirmed, not as a verdict');
    } finally { globalThis.fetch = original; }
  });
});

test('a token that never left this tab still renews without an atomic lock', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
      sent.push(JSON.parse(options.body).refreshToken);
      return reply({ error: 'bad_gateway' }, 502);
    };
    setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
    window.localStorage.clear(); window.sessionStorage.clear();
    try {
      await assert.rejects(api.clients(), problem => problem?.retryable === true);
      assert.deepEqual([sent, hasSession()], [['refresh-1'], true], 'the per-tab token renews under its in-memory guard');
    } finally { globalThis.fetch = original; }
  });
});

test('a shared token without a storable guard is not sent and keeps its credential', async () => {
  const original = globalThis.fetch, urls = [];
  globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  const setItem = window.sessionStorage.setItem;
  Object.defineProperty(window.sessionStorage, 'setItem', { value: () => { throw new Error('denied'); }, configurable: true });
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true);
    assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, hasSession(), window.sessionStorage.getItem('rma.session.refresh')], [0, true, 'refresh-1'], 'nothing is sent and the credential is kept for reauthentication');
  } finally { Object.defineProperty(window.sessionStorage, 'setItem', { value: setItem, configurable: true }); globalThis.fetch = original; }
});

test('a replacement that cannot be persisted leaves the replaced token guarded', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async url => url === '/api/auth/refresh' ? Promise.reject(new TypeError('Failed to fetch')) : reply({ error: 'unauthorized' }, 401);
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true);
    const setItem = window.sessionStorage.setItem;
    Object.defineProperty(window.sessionStorage, 'setItem', { value: () => { throw new Error('denied'); }, configurable: true });
    try { setSession({ accessToken: 'a2', refreshToken: 'refresh-2' }); } finally { Object.defineProperty(window.sessionStorage, 'setItem', { value: setItem, configurable: true }); }
    assert.deepEqual([window.sessionStorage.getItem('rma.session.refresh'), window.sessionStorage.getItem('rma.session.refresh.unconfirmed')], ['refresh-1', 'refresh-1'], 'the superseded token stays guarded until a replacement is readable');
  } finally { globalThis.fetch = original; }
});

test('a refresh that lands after a new login never revives the old session', async () => {
  const original = globalThis.fetch;
  let release, answerSent, rejected;
  const reached = eventBarrier(done => { answerSent = done; }, 'the superseded refresh presentation');
  globalThis.fetch = url => url === '/api/auth/refresh' ? new Promise(done => { release = () => done(reply({ accessToken: 'stale-access', refreshToken: 'stale-refresh', user })); answerSent(); }) : Promise.resolve(reply({ error: 'unauthorized' }, 401));
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    const pending = api.clients().catch(problem => { rejected = problem; return problem; });
    await reached.promise;
    setSession({ accessToken: 'login-access', refreshToken: 'login-refresh', user });
    release();
    assert.equal((await pending).retryable, true, 'the stale attempt reports a recoverable problem');
    assert.deepEqual([window.sessionStorage.getItem('rma.session.refresh'), hasSession()], ['login-refresh', true], 'the newer session is left intact');
  } finally {
    release?.();
    closeBarriers(reached);
    await rejected;
    globalThis.fetch = original;
  }
});

// A `window.open` clone copies the tab's sessionStorage once. Both clients hold the same raw token
// while localStorage and Web Locks are shared; each one reads only its own tab's copy.
const tabStore = map => ({ getItem: key => map.get(String(key)) ?? null, setItem: (key, value) => { map.set(String(key), String(value)); }, removeItem: key => { map.delete(String(key)); } });
async function clonedClients() {
  const shared = new Map();
  const firstTab = new Map();
  const original = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
  Object.defineProperty(window, 'localStorage', { value: tabStore(shared), configurable: true });
  Object.defineProperty(window, 'sessionStorage', { value: tabStore(firstTab), configurable: true });
  const first = await import('../src/api.js?clone=a');
  first.setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
  const copied = new Map(firstTab);
  const clone = await import('../src/api.js?clone=b');
  const asTab = async (map, run) => { const previous = window.sessionStorage; Object.defineProperty(window, 'sessionStorage', { value: tabStore(map), configurable: true }); try { return await run(); } finally { Object.defineProperty(window, 'sessionStorage', { value: previous, configurable: true }); } };
  const restore = () => { Object.defineProperty(window, 'localStorage', { value: original.localStorage, configurable: true }); Object.defineProperty(window, 'sessionStorage', { value: original.sessionStorage, configurable: true }); };
  return { first, clone, shared, copied, firstTab, asTab, restore };
}

test('a cloned tab never replays a token whose rotation already left a shared guard', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
    const token = JSON.parse(options.body).refreshToken;
    sent.push(token);
    if (token !== 'refresh-1') return reply({ error: 'unexpected_replay' }, 400);
    return reply({ accessToken: 'access-2', refreshToken: 'refresh-2', user });
  };
  const { first, clone, shared, copied, firstTab, asTab, restore } = await clonedClients();
  try {
    await asTab(firstTab, () => first.renewSession());
    assert.equal(firstTab.get('rma.session.refresh'), 'refresh-2', 'the original tab rotates normally');
    assert.equal([...shared.values()].some(value => value.includes('refresh-1')), false, 'the tab-scoped token never reaches the shared store');
    const outcome = await asTab(copied, () => clone.renewSession());
    assert.deepEqual([outcome.reason, sent], ['ambiguous', ['refresh-1']], 'the clone reauthenticates instead of presenting the retired token');
  } finally { globalThis.fetch = original; restore(); }
});

test('a cloned tab refuses a token whose answer was still pending when its owner disappeared', async () => {
  const original = globalThis.fetch, sent = [];
  let settle, answerSent;
  const reached = eventBarrier(done => { answerSent = done; }, 'the abandoned owner presentation');
  globalThis.fetch = (url, options = {}) => {
    if (url !== '/api/auth/refresh') return Promise.resolve(reply({ error: 'unauthorized' }, 401));
    const token = JSON.parse(options.body).refreshToken;
    sent.push(token);
    if (token !== 'refresh-1') return Promise.resolve(reply({ error: 'unexpected_replay' }, 400));
    return new Promise(done => { settle = done; answerSent(); });
  };
  const { first, clone, shared, copied, firstTab, asTab, restore } = await clonedClients();
  const previous = Object.defineProperty(window, 'sessionStorage', { value: tabStore(firstTab), configurable: true });
  let abandoned;
  try {
    abandoned = first.renewSession().catch(() => 'abandoned');
    await reached.promise;
    assert.ok([...shared.keys()].some(key => key.startsWith('rma.session.refresh.retired.')), 'a per-token fingerprint guard is shared before the answer arrives');
    // The owner never answers and its tab is gone: only the durable guard is left behind.
    crashTab();
    const outcome = await asTab(copied, () => clone.renewSession());
    assert.deepEqual([outcome.reason, sent], ['ambiguous', ['refresh-1']], 'the clone reauthenticates instead of replaying the abandoned token');
    assert.equal(shared.get('rma.session.refresh.unconfirmed') ?? null, null, 'no raw token was shared while it was pending');
  } finally {
    // Release the fake owner so nothing stays pending, then restore the harness.
    closeBarriers(reached);
    settle?.(reply({ accessToken: 'late', refreshToken: 'late-2', user }));
    await abandoned;
    Object.defineProperty(window, 'sessionStorage', { value: previous, configurable: true });
    globalThis.fetch = original; restore();
  }
});

test('a previously received successor is not replayed after its clone rotates it', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (_url, options) => {
    sent.push(JSON.parse(options.body).refreshToken);
    return reply({ accessToken: `access-${sent.length + 1}`, refreshToken: `refresh-${sent.length + 1}`, user });
  };
  const { first, clone, copied, firstTab, asTab, restore } = await clonedClients();
  try {
    assert.equal((await asTab(firstTab, () => first.renewSession())).ok, true);
    copied.set('rma.session.refresh', firstTab.get('rma.session.refresh'));
    assert.equal((await asTab(copied, () => clone.renewSession())).ok, true);
    const outcome = await asTab(firstTab, () => first.renewSession());
    assert.deepEqual([outcome.reason, sent], ['ambiguous', ['refresh-1', 'refresh-2']]);
  } finally { globalThis.fetch = original; restore(); }
});

test('an unchanged refresh token does not confirm a rotation or lift its guard', async () => {
  const original = globalThis.fetch;
  let sent = 0;
  globalThis.fetch = async () => { sent++; return reply({ accessToken: 'access-2', refreshToken: 'refresh-1', user }); };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    assert.equal((await renewSession()).reason, 'ambiguous');
    assert.equal((await renewSession()).reason, 'ambiguous');
    assert.equal(sent, 1);
  } finally { globalThis.fetch = original; }
});

test('a retired guard that cannot be written stops the dispatch and keeps the credential', async () => {
  const original = globalThis.fetch, urls = [];
  globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  const setItem = window.localStorage.setItem;
  // Only the shared fingerprint marker is refused: the tab-scoped guard store still works, so this is
  // not the same failure as an unwritable session store.
  Object.defineProperty(window.localStorage, 'setItem', { value: (key, value) => { if (String(key).startsWith('rma.session.refresh.retired.')) throw new Error('quota'); return setItem.call(window.localStorage, key, value); }, configurable: true });
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true);
    assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, hasSession(), window.sessionStorage.getItem('rma.session.refresh')], [0, true, 'refresh-1'], 'nothing is dispatched and nothing is deleted');
  } finally { Object.defineProperty(window.localStorage, 'setItem', { value: setItem, configurable: true }); globalThis.fetch = original; }
});

test('a session replaced while the confirmed body is being read never revives the old one', async () => {
  const original = globalThis.fetch;
  // The wait ends on the client asking for the confirmed body, not after a fixed number of immediates: how
  // many turns of the event loop a busy runner needs before reaching the fetch is not a behaviour of the
  // client, and a budget short enough to expire there leaves this test calling nothing at all.
  let confirmBodyRead = null, releaseBody = null, readTimer;
  const bodyRequested = new Promise(done => { confirmBodyRead = done; });
  globalThis.fetch = async url => {
    if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
    return { ok: true, status: 200, headers: new Headers(), json: () => { confirmBodyRead(); return new Promise(done => { releaseBody = () => done({ accessToken: 'stale-access', refreshToken: 'stale-refresh', user }); }); } };
  };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    const pending = renewSession();
    // Waiting for the read itself keeps the window deterministic; the timer only turns a client that never
    // reads the body into a named failure instead of a hanging test.
    await Promise.race([bodyRequested, new Promise((_, fail) => { readTimer = setTimeout(() => fail(new Error('the confirmed body was never read while the session was replaced')), 5000); })]);
    setSession({ accessToken: 'login-access', refreshToken: 'login-refresh', user });
    releaseBody();
    assert.equal((await pending).reason, 'superseded', 'the late body is discarded');
    assert.equal(window.sessionStorage.getItem('rma.session.refresh'), 'login-refresh', 'the newer session is intact');
  } finally {
    // Guaranteed release: a failing assertion above must never leave the fake answer, or another client's
    // fetch, waiting behind this test.
    clearTimeout(readTimer);
    releaseBody?.();
    globalThis.fetch = original;
  }
});

// --- The shell: warning, extension and transient failure --------------------------------------

test('the shell warns before the session ends and extends it without losing the open module', async () => {
  const original = globalThis.fetch;
  const deadline = new Date(Date.now() + 9 * 60_000).toISOString();
  const server = sessionServer({ sessionExpiresAt: deadline, loginExpiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString() });
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: deadline });
  const { container, root } = await renderShell();
  try {
    assert.equal(shellIsOpen(container), true, 'the shell restores the session');
    const warning = container.querySelector('.session-notice--warning');
    assert.ok(warning, 'a warning is visible before the session ends');
    assert.match(warning.textContent, /termina às \d{2}:\d{2}/, 'the warning names the moment the session ends');
    assert.match(warning.textContent, /faltam 9 min/, 'the warning says how long is left');
    assert.equal(currentModule(container), 'Visão geral');
    await click([...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => button.textContent.trim() === 'Minha conta'));
    await settle(2);
    assert.equal(currentModule(container), 'Minha conta');

    await click(buttonByText(container, 'Continuar por mais 8 horas'));
    assert.ok(container.querySelector('.session-extend-backdrop'), 'the extension asks to authenticate again');
    assert.equal(shellIsOpen(container), true, 'the shell stays mounted while the extension is open');
    type(container.querySelector('.session-extend input[type="email"]'), user.email);
    type(container.querySelector('.session-extend input[type="password"]'), 'senha-de-teste');
    await submit(container.querySelector('.session-extend form'));
    await settle(8);

    assert.equal(container.querySelector('.session-extend-backdrop'), null, 'the extension closes after a new session starts');
    assert.equal(container.querySelector('.session-notice--warning'), null, 'the warning is gone');
    assert.equal(shellIsOpen(container), true, 'the operator stays signed in');
    assert.equal(currentModule(container), 'Minha conta', 'the open module is preserved');
    assert.equal(server.loginCalls().length, 1, 'the extension starts a real session through the login endpoint');
    assert.equal(server.loginCalls()[0].body.email, user.email);
    assert.match(server.storedRefresh(), /^refresh-/, 'the new session is stored');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('the renewal notice offers a retry only when the answer allows one, and reauthentication otherwise', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    assert.equal(shellIsOpen(container), true);
    assert.equal(container.querySelector('.session-notice--retry'), null, 'no notice while the session renews normally');

    server.state.rejectAccess = true;
    server.state.refreshStatus = 429;
    const before = server.refreshCalls().length;
    await act(async () => { window.dispatchEvent(new window.Event('focus')); await tick(); });
    await settle();

    assert.equal(server.refreshCalls().length, before + 1, 'the stale access token triggers one renewal attempt');
    const notice = container.querySelector('.session-notice--retry');
    assert.ok(notice, 'the failed renewal is surfaced');
    assert.match(notice.textContent, /continua ativa|continua salva/, 'the notice states that the session is still valid');
    assert.match(notice.textContent, /Tentar novamente/);
    assert.equal(shellIsOpen(container), true, 'the operator is not sent back to the login screen');
    assert.equal(loginIsOpen(container), false);
    assert.match(container.textContent, /Ronaldo QA/, 'the session still identifies the operator');

    server.state.refreshStatus = 0;
    server.state.rejectAccess = false;
    await click(buttonByText(container, 'Tentar novamente'));
    await settle();
    assert.equal(container.querySelector('.session-notice--retry'), null, 'a successful retry dismisses the notice');
    assert.equal(shellIsOpen(container), true, 'the session survives the retry');
    assert.match(server.storedRefresh(), /^refresh-/, 'the rotated token is stored for the next request');

    server.state.rejectAccess = true;
    server.state.refreshStatus = 503;
    await act(async () => { window.dispatchEvent(new window.Event('focus')); await tick(); });
    await settle();
    const ambiguous = container.querySelector('.session-notice--retry');
    assert.equal(buttonByText(ambiguous, 'Tentar novamente'), undefined, 'no blind retry is offered');
    await click(buttonByText(ambiguous, 'Entrar novamente'));
    assert.deepEqual([Boolean(container.querySelector('.session-extend-backdrop')), shellIsOpen(container), currentModule(container)], [true, true, 'Visão geral'], 'the operator authenticates in place and the module stays mounted');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a definitive refusal of the renewal ends the shell session with an explanation', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    server.state.rejectAccess = true;
    server.state.refreshStatus = 401;
    server.state.refreshError = 'invalid_refresh_token';
    await act(async () => { window.dispatchEvent(new window.Event('focus')); await tick(); });
    await settle();

    assert.equal(loginIsOpen(container), true, 'only a definitive refusal returns to the login screen');
    assert.match(container.textContent, /Sua sessão foi encerrada/, 'the operator is told what happened');
    assert.equal(server.storedRefresh(), null, 'the ended session leaves no stored credential');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a rotated session whose profile read failed keeps the credential and retries only the profile', async () => {
  const original = globalThis.fetch;
  const early = sessionServer();
  globalThis.fetch = (url, options) => url === '/api/auth/me' ? reply({ error: 'unauthorized' }, 401) : early.fetchStub(url, options);
  setShellSession({ accessToken: 'access-0', refreshToken: 'refresh-0' });
  const first = await renderShell();
  try { assert.deepEqual([loginIsOpen(first.container), early.refreshCalls().length], [true, 1], 'the first read after a rotation is not renewed again'); }
  finally { await unmountShell(first.container, first.root); window.localStorage.clear(); window.sessionStorage.clear(); }
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  let profileFailures = 1, profileReads = 0;
  globalThis.fetch = (url, options) => {
    if (url !== '/api/auth/me') return server.fetchStub(url, options);
    profileReads += 1;
    return profileFailures-- > 0 ? reply({ error: 'internal_error' }, 503) : reply({ error: 'unauthorized' }, 401);
  };
  setShellSession({ accessToken: 'access-0', refreshToken: 'refresh-0', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    assert.match(container.textContent, /carregar seu perfil/, 'the failure names the profile read, not the session');
    assert.equal(server.storedRefresh(), 'refresh-2', 'the newly rotated credential is kept');
    await click(buttonByText(container, 'Tentar novamente'));
    await settle(8);
    assert.deepEqual([server.refreshCalls().length, profileReads, loginIsOpen(container)], [1, 2, true], 'the retry asks only the profile, and its explicit refusal ends the session');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a stored session past the eight-hour cap returns to login without being revived', async () => {
  const original = globalThis.fetch;
  const server = sessionServer();
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() - 60_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    assert.equal(loginIsOpen(container), true, 'the capped session returns to the login screen');
    assert.equal(server.refreshCalls().length, 0, 'a capped session is never presented to the server as renewable');
    assert.match(container.textContent, /8 horas terminou/, 'the reason is named');
    assert.equal(server.storedRefresh(), null, 'the expired credential is discarded');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('the shell signs out by itself when the eight-hour cap is reached', async () => {
  const original = globalThis.fetch;
  const deadline = new Date(Date.now() + 250).toISOString();
  const server = sessionServer({ sessionExpiresAt: deadline });
  globalThis.fetch = server.fetchStub;
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: deadline });
  const { container, root } = await renderShell();
  try {
    assert.equal(shellIsOpen(container), true);
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 600)); });
    await settle(4);
    assert.equal(loginIsOpen(container), true, 'the cap ends the session on its own');
    assert.match(container.textContent, /8 horas terminou/);
    assert.equal(server.storedRefresh(), null);
    assert.ok(server.calls.some(call => call.url === '/api/auth/logout'), 'the ended refresh token is revoked');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a failed first load of the scope lists keeps the session and offers a retry', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const base = server.fetchStub;
  let clientsFail = true;
  globalThis.fetch = async (url, options = {}) => (url === '/api/clients' && clientsFail) ? reply({ error: 'internal_error' }, 503) : base(url, options);
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    assert.equal(shellIsOpen(container), true, 'a failed load is not a failed session');
    assert.equal(loginIsOpen(container), false, 'the operator is not sent back to the login screen');
    assert.ok(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'), 'the failed load is retryable');
    assert.match(container.textContent, /Ronaldo QA/);

    clientsFail = false;
    await click(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'));
    await settle();
    assert.equal(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'), undefined, 'a successful retry clears the failure');
    assert.equal(shellIsOpen(container), true);
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a rotation whose replacement cannot be stored is reported as unconfirmed and reauthenticates', async () => {
  const original = globalThis.fetch, sent = [];
  const blocked = [];
  setRefreshBlockedHandler(outcome => blocked.push(outcome));
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  globalThis.fetch = async (url, options = {}) => {
    if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
    sent.push(JSON.parse(options.body).refreshToken);
    return reply({ accessToken: 'a2', refreshToken: 'refresh-2', user });
  };
  // Only the session credential itself is refused: the retired guard and the pending marker are written
  // first, so this refusal happens after the token was dispatched and a successor was issued.
  const setItem = window.sessionStorage.setItem;
  Object.defineProperty(window.sessionStorage, 'setItem', { value: (key, value) => { if (String(key) === 'rma.session.refresh') throw new Error('denied'); return setItem.call(window.sessionStorage, key, value); }, configurable: true });
  try {
    await assert.rejects(api.clients(), problem => problem?.retryable === true, 'the caller is told to authenticate again, not that the session ended');
    const outcome = await renewSession();
    assert.equal(outcome.ok, false, 'a rotation without a safe replacement is never reported as successful');
    assert.deepEqual([outcome.reason, blocked[0]?.reason], ['ambiguous', 'ambiguous'], 'the refusal is unconfirmed, so no blind retry is offered');
    assert.deepEqual(sent, ['refresh-1'], 'the superseded token is never presented a second time');
    assert.deepEqual([window.sessionStorage.getItem('rma.session.refresh'), window.sessionStorage.getItem('rma.session.refresh.unconfirmed')], ['refresh-1', 'refresh-1'], 'the predecessor stays stored and guarded');
    assert.equal(hasSession(), true, 'the credential is kept for reauthentication');
  } finally {
    Object.defineProperty(window.sessionStorage, 'setItem', { value: setItem, configurable: true });
    globalThis.fetch = original;
  }
});

test('a memory-only session renews without an atomic lock and keeps the credential in memory', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    // The stores reject every write, so the login and its rotation live in this tab's memory alone.
    globalThis.fetch = async (url, options = {}) => {
      if (url !== '/api/auth/refresh') return options.headers?.authorization === 'Bearer a2' ? reply([{ id: 'c1' }]) : reply({ error: 'unauthorized' }, 401);
      sent.push(JSON.parse(options.body).refreshToken);
      return reply({ accessToken: 'a2', refreshToken: 'refresh-2', user });
    };
    // The stores reject every write: the login is only remembered by this tab's memory.
    const refuse = () => ({ getItem: () => null, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
    const previous = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
    Object.defineProperty(window, 'localStorage', { value: refuse(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: refuse(), configurable: true });
    try {
      setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
      assert.equal(hasSession(), true, 'the login is usable from memory');
      const outcome = await renewSession();
      assert.equal(outcome.ok, true, 'a credential this tab alone holds renews without the origin lock');
      assert.deepEqual([sent, await api.clients()], [['refresh-1'], [{ id: 'c1' }]], 'the dispatched credential is presented exactly once and the rotated access token is usable');
    } finally {
      Object.defineProperty(window, 'localStorage', { value: previous.localStorage, configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: previous.sessionStorage, configurable: true });
      globalThis.fetch = original;
    }
  });
});

test('a memory-only session whose answer is lost reauthenticates instead of resending it', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url !== '/api/auth/refresh') return reply({ error: 'unauthorized' }, 401);
      sent.push(JSON.parse(options.body).refreshToken);
      throw new TypeError('Failed to fetch');
    };
    const refuse = () => ({ getItem: () => null, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
    const previous = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
    Object.defineProperty(window, 'localStorage', { value: refuse(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: refuse(), configurable: true });
    try {
      setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
      const outcome = await renewSession();
      assert.equal(outcome.reason, 'ambiguous', 'the lost answer is unconfirmed even without a shared store');
      assert.deepEqual([sent, (await renewSession()).reason], [['refresh-1'], 'ambiguous'], 'the unconfirmed token is never presented again');
    } finally {
      Object.defineProperty(window, 'localStorage', { value: previous.localStorage, configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: previous.sessionStorage, configurable: true });
      globalThis.fetch = original;
    }
  });
});

test('a login succeeds with memory-only credentials when the browser rejects every write', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString() });
  globalThis.fetch = server.fetchStub;
  const previous = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
  const refuse = () => ({ getItem: () => null, setItem: () => { throw new Error('denied'); }, removeItem: () => { throw new Error('denied'); } });
  let container, root;
  try {
    Object.defineProperty(window, 'localStorage', { value: refuse(), configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: refuse(), configurable: true });
    // The shell keeps its own memory of the session: a rejected write must leave it with nothing.
    setShellSession(null);
    ({ container, root } = await renderShell());
    await settle(8);
    assert.equal(loginIsOpen(container), true, 'the operator starts from the login screen');
    type(container.querySelector('input[type="email"]'), user.email);
    type(container.querySelector('input[type="password"]'), 'senha-de-teste');
    await submit(container.querySelector('form'));
    await settle(8);

    assert.equal(server.loginCalls().length, 1, 'the login reaches the server');
    assert.deepEqual([shellIsOpen(container), loginIsOpen(container)], [true, false], 'the new session is active even though nothing could be stored');
    assert.equal(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'), undefined, 'the authenticated lists load with the memory-only credential');
    assert.ok(server.calls.some(call => call.url === '/api/clients' && call.authorization === 'Bearer access-2'), 'the requests carry the new access token');
  } finally {
    Object.defineProperty(window, 'localStorage', { value: previous.localStorage, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: previous.sessionStorage, configurable: true });
    globalThis.fetch = original;
    if (container && root) await unmountShell(container, root);
  }
});

// --- Credential provenance -------------------------------------------------------------------
// A credential a browser store refuses is issued to this tab alone, so a later renewal must keep
// renewing it instead of adopting another login that happens to be stored. The other half of the same
// rule is the read: a store the browser refuses to read is not proof that no credential is stored, so
// nothing may be renewed as if only this tab knew it.

/** A store the browser can start refusing reads and writes of at a chosen moment. */
const sealableStore = (sealed = false) => {
  const map = new Map();
  const state = { sealed };
  const guard = () => { if (state.sealed) throw new Error('denied'); };
  return {
    map, state,
    seal: () => { state.sealed = true; },
    open: () => { state.sealed = false; },
    getItem: key => (guard(), map.get(String(key)) ?? null),
    setItem: (key, value) => { guard(); map.set(String(key), String(value)); },
    removeItem: key => { guard(); map.delete(String(key)); }
  };
};
const withStores = async (stores, run) => {
  const previous = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
  for (const [name, value] of Object.entries(stores)) Object.defineProperty(window, name, { value, configurable: true });
  try { return await run(); } finally {
    Object.defineProperty(window, 'localStorage', { value: previous.localStorage, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: previous.sessionStorage, configurable: true });
  }
};

test('a credential the stores refused keeps renewing itself instead of adopting another stored login', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: `access-${sent.length + 1}`, refreshToken: `refresh-${sent.length + 1}`, user }); }
      return options.headers?.authorization === `Bearer access-${sent.length + 1}` ? reply([client]) : reply({ error: 'unauthorized' }, 401);
    };
    const local = sealableStore(), tab = sealableStore();
    try {
      await withStores({ localStorage: local, sessionStorage: tab }, async () => {
        // A different login already sits in the persistent store when this one starts.
        local.map.set('rma.session.refresh', 'refresh-other-login');
        local.seal(); tab.seal();
        setSession({ accessToken: 'access-1', refreshToken: 'refresh-memory-1' }, { remember: false });
        assert.deepEqual([hasSession(), sent], [true, []], 'the login is usable although nothing could be stored');
        assert.equal((await renewSession()).ok, true, 'a credential this tab alone holds still renews');
        // A stored login of another client becomes visible: it is not this tab's credential.
        local.open(); local.map.set('rma.session.refresh', 'refresh-other-login');
        assert.equal((await renewSession()).ok, true, 'the renewal continues from the credential this tab issued');
        assert.deepEqual(sent, ['refresh-memory-1', 'refresh-2'], 'the other stored login is never presented by this tab');
        assert.deepEqual(await api.clients(), [client], 'valid session behavior is preserved');
      });
    } finally { globalThis.fetch = original; }
  });
});

test('a memory-only credential is persisted again once the stores accept it', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: `access-${sent.length + 1}`, refreshToken: `refresh-${sent.length + 1}`, user }); }
      return options.headers?.authorization === `Bearer access-${sent.length + 1}` ? reply([client]) : reply({ error: 'unauthorized' }, 401);
    };
    const local = sealableStore(), tab = sealableStore();
    try {
      await withStores({ localStorage: local, sessionStorage: tab }, async () => {
        local.seal(); tab.seal();
        setSession({ accessToken: 'access-1', refreshToken: 'refresh-memory-1' }, { remember: false });
        assert.equal((await renewSession()).ok, true, 'the memory-only credential renews');
        tab.open();
        assert.equal((await renewSession()).ok, true, 'the next rotation is stored for this tab');
        assert.deepEqual([tab.map.get('rma.session.refresh'), sent], ['refresh-3', ['refresh-memory-1', 'refresh-2']], 'the accepted store receives the successor');
        assert.deepEqual(await api.clients(), [client], 'the tab keeps a valid session');
      });
    } finally { globalThis.fetch = original; }
  });
});

test('a stored credential whose reads fail is never renewed as if only this tab held it', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, urls = [];
    globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
    const local = sealableStore(), tab = sealableStore();
    tab.map.set('rma.session.refresh', 'refresh-stored-1');
    try {
      await withStores({ localStorage: local, sessionStorage: tab }, async () => {
        // A reload: the credential is read from the store at load time, as a browser tab does.
        const reloaded = await import('../src/api.js?provenance=reload');
        assert.equal(reloaded.hasSession(), true, 'the reload found the stored credential');
        local.seal(); tab.seal();
        urls.length = 0;
        const outcome = await reloaded.renewSession();
        assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, outcome.reason], [0, 'ambiguous'], 'a read the browser refused is not proof that the credential is unknown to other clients');
        assert.equal(reloaded.hasSession(), true, 'the credential stays for reauthentication');
      });
    } finally { globalThis.fetch = original; }
  });
});

test('a stored credential whose reads fail also fails closed while the origin lock is available', async () => {
  const original = globalThis.fetch, urls = [];
  globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
  const local = sealableStore(), tab = sealableStore();
  tab.map.set('rma.session.refresh', 'refresh-stored-1');
  try {
    await withStores({ localStorage: local, sessionStorage: tab }, async () => {
      const reloaded = await import('../src/api.js?provenance=locked');
      assert.equal(reloaded.hasSession(), true, 'the reload found the stored credential');
      local.seal(); tab.seal();
      urls.length = 0;
      const outcome = await reloaded.renewSession();
      assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, outcome.reason], [0, 'ambiguous'], 'unknown reachability is not the same as a credential only this tab holds');
      assert.equal(reloaded.hasSession(), true, 'the credential is kept');
    });
  } finally { globalThis.fetch = original; }
});

test('a rotation of a shared credential adopts the confirmed answer of a waiter', async () => {
  const original = globalThis.fetch, sent = [];
  let release, answerSent, rejected;
  const reached = eventBarrier(done => { answerSent = done; }, 'the shared rotation presentation');
  globalThis.fetch = (url, options = {}) => {
    if (url !== '/api/auth/refresh') return Promise.resolve(reply({ error: 'unauthorized' }, 401));
    const token = JSON.parse(options.body).refreshToken;
    sent.push(token);
    return token === 'refresh-1' ? new Promise(done => { release = () => done(reply({ accessToken: 'a2', refreshToken: 'refresh-2', user })); answerSent(); }) : Promise.resolve(reply({ accessToken: 'a3', refreshToken: 'refresh-3', user }));
  };
  setSession({ accessToken: 'a1', refreshToken: 'refresh-1' });
  try {
    const first = api.clients().catch(problem => { rejected = problem; return problem; });
    await reached.promise;
    const other = await import('../src/api.js?reload=provenance');
    const waiting = other.renewSession();
    release();
    assert.equal((await waiting).ok, true, 'the waiter adopts the rotation the first tab confirmed');
    await first;
    assert.deepEqual(sent, ['refresh-1', 'refresh-2'], 'the stored successor is presented, never the retired predecessor');
  } finally {
    release?.();
    closeBarriers(reached);
    await rejected;
    globalThis.fetch = original;
  }
});

// --- Store resolution: a refused property is not an absent store -------------------------------
// A browser can expose `window.sessionStorage` and still refuse to hand it over (a `SecurityError` from
// the getter, as in a locked-down or partitioned context). That refusal says nothing about whether a
// credential is stored, so it must never be read as "nothing is stored here".

/** A window whose store properties throw when they are resolved, the way a hardened browser does. */
const denyStoreProperty = (window_, name) => {
  const had = Object.getOwnPropertyDescriptor(window_, name);
  Object.defineProperty(window_, name, { get() { throw new Error(`SecurityError: ${name} denied`); }, configurable: true });
  return () => {
    if (had) Object.defineProperty(window_, name, had); else delete window_[name];
  };
};

test('a credential in a store whose property is refused is not renewed as if only this tab held it', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, urls = [];
    globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
    const local = sealableStore(), tab = sealableStore();
    tab.map.set('rma.session.refresh', 'refresh-stored-1');
    try {
      await withStores({ localStorage: local, sessionStorage: tab }, async () => {
        // A reload reads the credential while the stores are still resolvable, as a browser tab does.
        const reloaded = await import('../src/api.js?getter=unlocked');
        assert.equal(reloaded.hasSession(), true, 'the reload found the stored credential');
        // From here on the properties refuse to resolve: the credential is still there, unseen.
        const restoreTab = denyStoreProperty(window, 'sessionStorage'), restoreLocal = denyStoreProperty(window, 'localStorage');
        try {
          urls.length = 0;
          const outcome = await reloaded.renewSession();
          assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, outcome.reason], [0, 'ambiguous'], 'an unresolvable store is not proof that no credential is persisted');
          assert.equal(reloaded.hasSession(), true, 'the credential stays for reauthentication');
          await assert.rejects(reloaded.api.clients(), problem => problem?.retryable === true, 'the caller is told to authenticate again, not that the session ended');
          assert.deepEqual(urls.filter(url => url === '/api/auth/refresh'), [], 'no renewal is ever dispatched on an unknown store');
        } finally { restoreLocal(); restoreTab(); }
      });
    } finally { globalThis.fetch = original; }
  });
});

test('a credential in a refused store also fails closed while the origin lock is available', async () => {
  const original = globalThis.fetch, urls = [];
  globalThis.fetch = async url => { urls.push(url); return reply({ error: 'unauthorized' }, 401); };
  const local = sealableStore(), tab = sealableStore();
  tab.map.set('rma.session.refresh', 'refresh-stored-1');
  try {
    await withStores({ localStorage: local, sessionStorage: tab }, async () => {
      const reloaded = await import('../src/api.js?getter=locked');
      assert.equal(reloaded.hasSession(), true, 'the reload found the stored credential');
      const restoreTab = denyStoreProperty(window, 'sessionStorage'), restoreLocal = denyStoreProperty(window, 'localStorage');
      try {
        urls.length = 0;
        const outcome = await reloaded.renewSession();
        assert.deepEqual([urls.filter(url => url === '/api/auth/refresh').length, outcome.reason], [0, 'ambiguous'], 'an unresolvable store leaves the reachability unknown, so the lock is not evidence of safety');
        assert.equal(reloaded.hasSession(), true, 'the credential is kept');
      } finally { restoreLocal(); restoreTab(); }
    });
  } finally { globalThis.fetch = original; }
});

test('a genuinely absent store still renews this tab credential without the origin lock', async () => {
  await withoutLocks(async () => {
    const original = globalThis.fetch, sent = [];
    globalThis.fetch = async (url, options = {}) => {
      if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: 'access-2', refreshToken: 'refresh-2', user }); }
      return options.headers?.authorization === 'Bearer access-2' ? reply([client]) : reply({ error: 'unauthorized' }, 401);
    };
    // A store that does not exist at all is a real fact: the credential was written nowhere, so this tab
    // alone holds it and no other client can present it.
    const previous = { localStorage: window.localStorage, sessionStorage: window.sessionStorage };
    Object.defineProperty(window, 'localStorage', { value: null, configurable: true });
    Object.defineProperty(window, 'sessionStorage', { value: null, configurable: true });
    try {
      setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
      assert.equal(hasSession(), true, 'the login is usable from memory');
      assert.equal((await renewSession()).ok, true, 'a credential no store was ever offered for renews without the origin lock');
      assert.deepEqual([sent, await api.clients()], [['refresh-1'], [client]], 'valid session behavior is preserved');
    } finally {
      Object.defineProperty(window, 'localStorage', { value: previous.localStorage, configurable: true });
      Object.defineProperty(window, 'sessionStorage', { value: previous.sessionStorage, configurable: true });
      globalThis.fetch = original;
    }
  });
});

test('a login whose store property is refused still signs in and keeps working from memory', async () => {
  const original = globalThis.fetch, sent = [];
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/refresh') { sent.push(JSON.parse(options.body).refreshToken); return reply({ accessToken: 'access-2', refreshToken: 'refresh-2', user }); }
    return options.headers?.authorization === 'Bearer access-2' ? reply([client]) : reply({ error: 'unauthorized' }, 401);
  };
  const restoreTab = denyStoreProperty(window, 'sessionStorage'), restoreLocal = denyStoreProperty(window, 'localStorage');
  try {
    const outcome = setSession({ accessToken: 'access-1', refreshToken: 'refresh-1' });
    assert.deepEqual([outcome.stored, hasSession()], [false, true], 'the login is usable although the store never resolved');
    // The login was actually stored in neither place, so this tab alone holds it.
    assert.equal((await renewSession()).ok, true, 'the credential renews under its own guard');
    assert.deepEqual([sent, await api.clients()], [['refresh-1'], [client]], 'valid session behavior is preserved');
  } finally { restoreLocal(); restoreTab(); globalThis.fetch = original; }
});

// --- The shell: an unanswered scope list is not an empty account (H41) -------------------------

test('restoring the shell does not announce an empty account before the scope lists arrive', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const base = server.fetchStub;
  let releaseScope;
  const scopeGate = new Promise(resolve => { releaseScope = resolve; });
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/clients' || url === '/api/contracts') await scopeGate;
    return base(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await waitForShellElement(() => shellIsOpen(container) && /Carregando clientes e contratos/.test(container.textContent), 'Pending scope state');
    assert.equal(shellIsOpen(container), true, 'the session is restored while the lists are still pending');
    assert.match(container.textContent, /Carregando clientes e contratos/, 'the module area says it is loading');
    assert.match(container.textContent, /Carregando contrato/, 'the sidebar says it is loading instead of claiming emptiness');
    assert.doesNotMatch(container.textContent, /Nenhum cliente cadastrado/, 'no false empty scope while the lists are pending');
    assert.doesNotMatch(container.textContent, /Nenhum contrato cadastrado/, 'no false empty account while the lists are pending');
    assert.equal(container.querySelector('#scope-client'), null, 'the module waits for the scope instead of rendering an empty selector');

    releaseScope();
    await waitForShellElement(() => container.querySelector('#scope-client'), 'Resolved client selector');
    assert.match(container.textContent, /Contrato selecionado/, 'the sidebar names the selected contract');
    assert.match(container.textContent, /Por hora/, 'the sidebar shows the resolved contract');
    assert.doesNotMatch(container.textContent, /Carregando clientes e contratos|Carregando contrato/, 'the loading notice leaves once the lists arrive');
    assert.doesNotMatch(container.textContent, /Nenhum contrato cadastrado/, 'a loaded account with contracts is never reported as empty');
    assert.equal(container.querySelector('#scope-client')?.value, 'c1', 'the resolved client is offered to the operator');
    // R4-H06: the footer says which module's selection it is describing, and follows the module.
    assert.match(container.textContent, /Visão geral/, 'the footer names the module in view');
    const parametersModule = [...container.querySelectorAll('nav[aria-label="Módulos"] button')].find(button => /Parâmetros/.test(button.textContent));
    assert.ok(parametersModule, 'the rail offers the parameters module');
    await click(parametersModule);
    await waitForShellElement(() => /Parâmetros & clientes/.test(container.textContent), 'Parameters module');
  } finally { releaseScope(); globalThis.fetch = original; await unmountShell(container, root); }
});

test('a genuinely empty account still shows the empty state after the scope resolves', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const base = server.fetchStub;
  globalThis.fetch = async (url, options = {}) => (url === '/api/clients' || url === '/api/contracts') ? reply([]) : base(url, options);
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await waitForShellElement(() => /Nenhum contrato cadastrado/.test(container.textContent), 'Empty contract state');
    assert.match(container.textContent, /Nenhum contrato cadastrado/, 'a real empty account is still reported');
    assert.match(container.textContent, /Nenhum cliente cadastrado/, 'the scope explains there is no client yet');
    assert.doesNotMatch(container.textContent, /Carregando clientes e contratos|Carregando contrato/, 'the search is over, not still pending');
    assert.equal(shellIsOpen(container), true);
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

// --- The shell: a later scope failure is not a scope reset (H41 follow-up) --------------------

// The operator is editing a client and creates another one from the same panel. The creation
// succeeds, but the list read that follows fails. This is the public trigger for a scope refresh
// after the first answer, and the mounted Parameters form is what must not be discarded.
async function waitForShellElement(find, label) {
  const deadline = performance.now() + RACE_BOUND_MS;
  while (!find() && performance.now() < deadline) await settle(1);
  const element = find();
  assert.ok(element, `${label} must render`);
  return element;
}

async function openParametersWithEditForm(container) {
  await click(await waitForShellElement(() => railButton(container, 'Parâmetros'), 'Parameters navigation'));
  await click(await waitForShellElement(() => container.querySelector('button[aria-label="Editar Padaria Central"]'), 'Client edit action'));
  await settle(2);
  assert.ok(container.querySelector('#client-edit-name'), 'the client edit form is mounted');
  type(container.querySelector('#client-edit-name'), 'Padaria Central Editada');
  await click(await waitForShellElement(() => container.querySelector('[data-support-target="parameters-add-client"]'), 'Client create action'));
  await waitForShellElement(() => container.querySelector('[role="dialog"] #client-name'), 'Client create dialog');
  type(container.querySelector('#client-name'), 'Cliente Novo');
  type(container.querySelector('#client-cnpj'), '11444777000161');
}

test('a transient scope refresh failure keeps the selected scope and the mounted form', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const base = server.fetchStub;
  let clientsMode = 'ok';
  let created = null;
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/clients' && method === 'POST') { created = { id: 'c2', name: 'Cliente Novo', cnpj: '11444777000161' }; return reply(created, 201); }
    if (url === '/api/clients') {
      if (clientsMode === 'fail') return reply({ error: 'internal_error' }, 503);
      return reply(created ? [client, created] : [client]);
    }
    if (url.endsWith('/rates')) return reply([]);
    return base(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await openParametersWithEditForm(container);

    clientsMode = 'fail';
    await submit(container.querySelector('.client-create-form'));
    await settle(8);

    const notice = buttonByText(container, 'Entendi');
    if (notice) await click(notice);
    assert.equal(container.querySelector('#client-edit-name')?.value, 'Padaria Central Editada', 'the unsaved edit form survives the failed refresh');
    assert.match(container.textContent, /Por hora/, 'the sidebar still names the selected contract');
    assert.match(container.textContent, /Padaria Central/, 'the known client list is kept');
    assert.doesNotMatch(container.textContent, /Nenhum cliente\./, 'the failed refresh is not reported as an empty list');
    assert.ok(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'), 'the failure stays retryable');

    clientsMode = 'ok';
    await click(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'));
    await settle(10);
    assert.equal(buttonByText(container, 'Tentar atualizar clientes e contratos novamente'), undefined, 'a successful retry clears the failure');
    assert.equal(container.querySelector('#client-edit-name')?.value, 'Padaria Central Editada', 'the form state also survives the recovery');
    assert.match(container.textContent, /Por hora/, 'the selected contract is still the same');
    assert.match(container.textContent, /Cliente Novo/, 'the retry brings the list up to date');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a definitive denial on a later scope refresh ends the session instead of keeping the scope', async () => {
  const original = globalThis.fetch;
  const server = sessionServer({ sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const base = server.fetchStub;
  let deny = false;
  globalThis.fetch = async (url, options = {}) => {
    const method = options.method ?? 'GET';
    if (url === '/api/clients' && method === 'POST') return reply({ id: 'c2', name: 'Cliente Novo', cnpj: '11444777000161' }, 201);
    if (url === '/api/clients' && deny) return reply({ error: 'unauthorized' }, 401);
    if (url.endsWith('/rates')) return reply([]);
    return base(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  try {
    await openParametersWithEditForm(container);
    deny = true;
    await submit(container.querySelector('.client-create-form'));
    await settle(10);

    assert.equal(loginIsOpen(container), true, 'a definitive denial returns to the login screen');
    assert.equal(shellIsOpen(container), false, 'the shell and its scope are not kept');
    assert.equal(server.storedRefresh(), null, 'no credential survives the denial');
    assert.doesNotMatch(container.textContent, /Padaria Central|Por hora/, 'nothing of the previous scope is retained');
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

test('a different account in the extension does not inherit the previous scope', async () => {
  const original = globalThis.fetch;
  const deadline = new Date(Date.now() + 9 * 60_000).toISOString();
  const server = sessionServer({ sessionExpiresAt: deadline, loginExpiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString() });
  const base = server.fetchStub;
  const otherUser = { id: 'u2', name: 'Outro Operador', email: 'outro@example.com' };
  const otherClient = { id: 'c9', name: 'Outro Cliente', cnpj: '11444777000161' };
  const otherContract = { id: 'ct9', clientId: 'c9', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2 };
  let afterLogin = false;
  let releaseLists;
  const listsGate = new Promise(resolve => { releaseLists = resolve; });
  const otherSummary = {
    contractId: 'ct9',
    totals: { normalMinutes: 30, extraMinutes: 0, specialMinutes: 0, totalMinutes: 30, amountCents: 5000 },
    breakdown: { modality: 'RETAINER_WITH_INCLUDED_VISITS', visits: [] },
    entries: [], state: 'DRAFT', clientName: otherClient.name
  };
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/login') {
      afterLogin = true;
      const response = await base(url, options);
      return reply({ ...(await response.json()), user: otherUser });
    }
    if (afterLogin && (url === '/api/clients' || url === '/api/contracts')) {
      await listsGate;
      return reply(url === '/api/clients' ? [otherClient] : [otherContract]);
    }
    if (afterLogin && url.endsWith('/summary')) return reply(otherSummary);
    return base(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: deadline });
  const { container, root } = await renderShell();
  try {
    assert.match(container.textContent, /Por hora/, 'the first account owns the selected contract');
    await click(buttonByText(container, 'Continuar por mais 8 horas'));
    type(container.querySelector('.session-extend input[type="email"]'), otherUser.email);
    type(container.querySelector('.session-extend input[type="password"]'), 'senha-de-teste');
    await submit(container.querySelector('.session-extend form'));
    await settle(6);

    assert.match(container.textContent, /Outro Operador/, 'the new account is identified');
    assert.doesNotMatch(container.textContent, /Padaria Central|Por hora/, 'the previous account scope is not kept while the new lists load');
    assert.match(container.textContent, /Carregando contrato/, 'the sidebar is loading the new account, not reusing the old one');

    releaseLists();
    await settle(10);
    assert.equal(container.querySelector('#scope-client')?.value, 'c9', 'the new account scope is selected from its own lists');
    assert.match(container.textContent, /Outro Cliente/, 'the new client is shown');
    assert.doesNotMatch(container.textContent, /Padaria Central/, 'the previous client is gone');
    assert.match(container.textContent, /Abono/, 'the new contract is the one shown');
  } finally { releaseLists(); globalThis.fetch = original; await unmountShell(container, root); }
});

test('a malformed identity in the extension does not inherit the previous scope', async () => {
  const original = globalThis.fetch;
  const deadline = new Date(Date.now() + 9 * 60_000).toISOString();
  const server = sessionServer({ sessionExpiresAt: deadline, loginExpiresAt: new Date(Date.now() + 8 * 3_600_000).toISOString() });
  const base = server.fetchStub;
  // Neither account carries an id or an e-mail: an unusable identity can never prove that the
  // operator is the same one, so it must not inherit the previous scope.
  const currentUser = { name: 'Ronaldo QA' };
  const nextUser = { name: 'Outro Operador' };
  const otherClient = { id: 'c9', name: 'Outro Cliente', cnpj: '11444777000161' };
  const otherContract = { id: 'ct9', clientId: 'c9', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2 };
  const otherSummary = {
    contractId: 'ct9',
    totals: { normalMinutes: 30, extraMinutes: 0, specialMinutes: 0, totalMinutes: 30, amountCents: 5000 },
    breakdown: { modality: 'RETAINER_WITH_INCLUDED_VISITS', visits: [] },
    entries: [], state: 'DRAFT', clientName: otherClient.name
  };
  let afterLogin = false;
  let releaseLists;
  const listsGate = new Promise(resolve => { releaseLists = resolve; });
  globalThis.fetch = async (url, options = {}) => {
    if (url === '/api/auth/me') return reply(currentUser);
    if (url === '/api/auth/login') {
      afterLogin = true;
      const response = await base(url, options);
      return reply({ ...(await response.json()), user: nextUser });
    }
    if (afterLogin && (url === '/api/clients' || url === '/api/contracts')) {
      await listsGate;
      return reply(url === '/api/clients' ? [otherClient] : [otherContract]);
    }
    if (afterLogin && url.endsWith('/summary')) return reply(otherSummary);
    return base(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: deadline });
  const { container, root } = await renderShell();
  try {
    assert.match(container.textContent, /Ronaldo QA/, 'the malformed first account still opens the shell');
    assert.match(container.textContent, /Por hora/, 'the first account owns the selected contract');
    await click(buttonByText(container, 'Continuar por mais 8 horas'));
    type(container.querySelector('.session-extend input[type="email"]'), 'outro@example.com');
    type(container.querySelector('.session-extend input[type="password"]'), 'senha-de-teste');
    await submit(container.querySelector('.session-extend form'));
    await settle(6);

    assert.match(container.textContent, /Outro Operador/, 'the new account is identified by name');
    assert.doesNotMatch(container.textContent, /Padaria Central|Por hora/, 'an unusable identity never keeps the previous scope');
    assert.match(container.textContent, /Carregando contrato/, 'the sidebar loads the new account instead of reusing the old one');

    releaseLists();
    await settle(10);
    assert.equal(container.querySelector('#scope-client')?.value, 'c9', 'the new account scope is selected from its own lists');
    assert.match(container.textContent, /Outro Cliente/, 'the new client is shown');
    assert.doesNotMatch(container.textContent, /Padaria Central/, 'the previous client is gone');
    assert.match(container.textContent, /Abono/, 'the new contract is the one shown');
  } finally { releaseLists(); globalThis.fetch = original; await unmountShell(container, root); }
});

test('R5: select clients without a contract, restore the overview and create the first contract in the correct client', async () => {
  const original = globalThis.fetch;
  const server = sessionServer();
  const pending = { id: 'c-awaiting', name: 'Cliente sem contrato', cnpj: '11444777000161' };
  const retainerClient = { id: 'c-retainer', name: 'Cliente de abono', cnpj: '11222333000262' };
  const retainer = { id: 'ct-retainer', clientId: retainerClient.id, contractType: 'VARIABLE', billingMode: 'RETAINER_WITH_INCLUDED_VISITS', includedVisits: 2, retainerFeeCents: 80000 };
  let created, postedClient;
  let clientWrites = 0;
  globalThis.fetch = async (url, options = {}) => {
    const writing = options.method === 'POST';
    if (url === '/api/clients') {
      if (writing) { clientWrites += 1; return reply({ error: 'unexpected_creation' }, 400); }
      return reply([client, pending, retainerClient]);
    }
    if (url === '/api/contracts') {
      if (writing) {
        postedClient = JSON.parse(options.body).clientId;
        created = { id: 'ct-created', clientId: postedClient, contractType: 'VARIABLE', billingMode: 'HOURLY_FROM_FIRST_VISIT' };
        return reply(created, 201);
      }
      return reply([contract, retainer, ...(created ? [created] : [])]);
    }
    if (url.endsWith('/rates') || url.startsWith('/api/audit')) return reply([]);
    if (url === '/api/trash') return reply({ clients: [], contracts: [] });
    return server.fetchStub(url, options);
  };
  setShellSession({ accessToken: 'access-1', refreshToken: 'refresh-1', sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString() });
  const { container, root } = await renderShell();
  const nav = label => click(railButton(container, label));
  const rail = () => container.querySelector('nav[aria-label="Módulos"]').textContent;
  const selectClient = async id => {
    const select = container.querySelector('#scope-client');
    select.value = id;
    await act(async () => { select.dispatchEvent(new select.ownerDocument.defaultView.Event('change', { bubbles: true })); });
  };
  const heading = name => [...container.querySelectorAll('h2')].find(el => el.textContent.trim() === name);
  try {
    await waitForShellElement(() => heading('Total'), 'R5 original total');
    await nav('Parâmetros');
    const pendingButton = await waitForShellElement(() => container.querySelector(`button.client-select[aria-label="Selecionar ${pending.name}"]`), 'R5 client without a contract');
    await click(pendingButton);
    assert.ok(heading('Contratos de Cliente sem contrato'));
    assert.equal(buttonByText(container, 'Criar contrato').disabled, false);

    await nav('Visão geral');
    await selectClient(pending.id);
    assert.equal(container.querySelector('#scope-client').value, pending.id);
    assert.equal(container.querySelector('#scope-contract'), null);
    assert.equal(heading('Total'), undefined);
    await selectClient(client.id);
    await waitForShellElement(() => heading('Total'), 'R5 recovered total without reload');
    assert.equal(container.querySelector('#scope-contract').value, contract.id);
    await selectClient(retainerClient.id);
    assert.match(rail(), /Abono \+ visitas/);
    await nav('Lixeira');
    const footer = container.querySelector('section[aria-label="Resumo do contrato selecionado"]');
    assert.match(footer.textContent, /Contrato selecionadoLIXEIRANenhum contrato selecionado neste módulo/);
    assert.match(rail(), /Nenhum contrato selecionado neste módulo/);
    assert.doesNotMatch(rail(), /Por hora|Abono \+ visitas/);

    await nav('Parâmetros');
    assert.ok(heading('Contratos de Cliente de abono'), 'the one panel context follows the operator into Parameters');
    await click(container.querySelector(`button.client-select[aria-label="Selecionar ${pending.name}"]`));
    assert.ok(heading('Contratos de Cliente sem contrato'), 'selecting the client changes the Parameters chain');
    await click(await waitForShellElement(() => container.querySelector('[data-support-target="parameters-add-client"]'), 'Client create action'));
    await waitForShellElement(() => container.querySelector('[role="dialog"] #client-name'), 'Client create dialog');
    await act(async () => {
      type(container.querySelector('#client-name'), 'Cadastro inválido');
      type(container.querySelector('#client-cnpj'), '22.334.455/0001-00');
    });
    await submit(container.querySelector('.client-create-form'));
    const cnpj = container.querySelector('#client-cnpj');
    assert.equal(cnpj.getAttribute('aria-invalid'), 'true');
    const error = container.querySelector('.client-create-form [role="alert"]');
    assert.equal(cnpj.getAttribute('aria-describedby'), error.id);
    assert.match(error.textContent, /CNPJ/);
    assert.equal(clientWrites, 0);
    await click(container.querySelector('[role="dialog"] .dialog-actions .btn'));
    await click(buttonByText(container, 'Criar contrato'));
    await waitForShellElement(() => buttonByText(container, 'Nova vigência'), 'R5 first contract unlocks rates');
    assert.equal(postedClient, pending.id);
  } finally { globalThis.fetch = original; await unmountShell(container, root); }
});

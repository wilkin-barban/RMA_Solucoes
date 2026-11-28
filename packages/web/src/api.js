const base = '/api';

let accessToken = null;
let refreshToken = null;
let onExpired = () => {};

export function setSession(tokens) {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
}
export function clearSession() {
  accessToken = null;
  refreshToken = null;
}
export function hasSession() {
  return Boolean(accessToken);
}
export function setExpiredHandler(handler) {
  onExpired = handler;
}

async function request(path, { method = 'GET', body, retry = true, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (accessToken) headers.authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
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

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/auth/logout', { method: 'POST', body: { refreshToken } }),
  me: () => request('/auth/me'),
  clients: () => request('/clients'),
  createClient: name => request('/clients', { method: 'POST', body: { name } }),
  contracts: clientId => request(`/contracts${clientId ? `?clientId=${clientId}` : ''}`),
  createContract: body => request('/contracts', { method: 'POST', body }),
  rates: contractId => request(`/contracts/${contractId}/rates`),
  createRate: (contractId, body) => request(`/contracts/${contractId}/rates`, { method: 'POST', body }),
  equipments: clientId => request(`/equipments${clientId ? `?clientId=${clientId}` : ''}`),
  createEquipment: body => request('/equipments', { method: 'POST', body }),
  deleteEquipment: id => request(`/equipments/${id}`, { method: 'DELETE' }),
  holidays: () => request('/holidays'),
  createHoliday: body => request('/holidays', { method: 'POST', body }),
  entries: (contractId, month) => request(`/entries?contractId=${contractId}&month=${month}`),
  createEntry: body => request('/entries', { method: 'POST', body }),
  createPreview: body => request('/entries/preview', { method: 'POST', body }),
  updateEntry: (id, body) => request(`/entries/${id}`, { method: 'PUT', body }),
  deleteEntry: id => request(`/entries/${id}`, { method: 'DELETE' }),
  calculation: id => request(`/entries/${id}/calculation`),
  summary: (contractId, month) => request(`/contracts/${contractId}/months/${month}/summary`),
  closings: contractId => request(`/closings${contractId ? `?contractId=${contractId}` : ''}`),
  closing: id => request(`/closings/${id}`),
  createClosing: body => request('/closings', { method: 'POST', body }),
  transition: (id, to) => request(`/closings/${id}/transition`, { method: 'POST', body: { to } }),
  reopen: (id, reason) => request(`/closings/${id}/reopen`, { method: 'POST', body: { reason } }),
  closingPdf: id => request(`/closings/${id}/pdf`, { raw: true })
};

// Personal UI preferences only: not operational data or provider context.
export const namingInterval = 7 * 24 * 60 * 60 * 1000;
const nameKey = id => 'rma.support.nickname.' + id;
const inviteKey = id => 'rma.support.naming-offered.' + id;
const word = /^[\p{L}][\p{L}\p{M}'’-]*$/u;
export function firstProfileName(value) {
  if (typeof value !== 'string' || value.includes('@')) return '';
  const first = value.normalize('NFC').trim().split(/\s+/u)[0];
  return first.length <= 40 && word.test(first) ? first : '';
}

export function normalizeMascotName(value) {
  if (typeof value !== 'string' || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value)) return '';
  const name = value.normalize('NFC').trim().replace(/ +/g, ' ');
  return name.length >= 2 && name.length <= 32 && /^[\p{L}\p{N}][\p{L}\p{M}\p{N} '’-]*$/u.test(name) ? name : '';
}

export function mascotGreeting(profileName, nickname) {
  const first = firstProfileName(profileName);
  const greeting = first ? 'Oi, ' + first + '!' : 'Oi!';
  const name = normalizeMascotName(nickname);
  return name ? greeting + ' Eu sou ' + name + '. Como posso te ajudar na Central Noturna?'
    : greeting + ' Sou a mascote da Central Noturna. Como posso te ajudar?';
}

export function browserMascotStorage() {
  try { return window.localStorage; } catch { return null; }
}

export function readMascotName(storage, id) {
  if (!id) return '';
  try { return normalizeMascotName(storage.getItem(nameKey(id))); } catch { return ''; }
}

export function saveMascotName(storage, id, value) {
  const nickname = normalizeMascotName(value);
  if (!id || !nickname) return false;
  try { storage.setItem(nameKey(id), nickname); return true; } catch { return false; }
}

/** Peek without consuming (R8-OBS-12): merely visiting Suporte must not spend
 * the invitation; it is claimed only when the operator dismisses or names. */
export function namingInviteDue(storage, id, now = Date.now()) {
  if (!id || !Number.isFinite(now) || readMascotName(storage, id)) return false;
  try {
    const stored = storage.getItem(inviteKey(id)), last = Number(stored);
    return !(stored && Number.isFinite(last) && now - last < namingInterval);
  } catch { return false; }
}

export function claimNamingInvite(storage, id, now = Date.now()) {
  if (!namingInviteDue(storage, id, now)) return false;
  try { storage.setItem(inviteKey(id), String(now)); return true; } catch { return false; }
}

/** R8-OBS-12: the name can be erased, back to plain "a mascote". */
export function clearMascotName(storage, id) {
  if (!id) return false;
  try { storage.removeItem(nameKey(id)); return true; } catch { return false; }
}

export function mascotDisplayName(nickname) {
  return normalizeMascotName(nickname) || 'a mascote';
}

/** R8-H02: the mascot, local guide and tutorial do not need the provider.
 * Only the free-form AI mode does, which is what aiIsAvailable gates. A failed
 * or pending status read therefore never makes the mascot disappear. */
export function mascotIsAvailable() {
  return true;
}

export function aiIsAvailable(settings) {
  return settings?.configured === true && settings?.enabled === true;
}

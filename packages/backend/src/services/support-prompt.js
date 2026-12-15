// R8-OBS-01: the Prompt Mestre is the one free text sent to the provider on every call,
// so it is scanned before it is saved, restored or dry-run. The scan returns only a reason
// code, never the matched text. Naming a credential ("nunca peça a senha") stays allowed;
// assigning one a value does not.
const SENSITIVE = [
  ['credential', /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{20,}|AKIA[A-Z0-9]{16}|Bearer\s+[A-Za-z0-9._-]{8,})/],
  ['credential', /\b(?:api[_ -]?key|chave de api|clave de api|senha|password|contrase(?:ñ|n)a|token|segredo|secreto|secret|clave|chave)\b\s*[:=]\s*\S+/i],
  ['email', /[\w.+-]+@[\w-]+\.[\w.]+/],
  ['cnpj', /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/],
  ['document', /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/],
  ['phone', /(?<!\d)(?:\+?55[\s-]?)?\(?\d{2}\)?[\s-]?9\d{4}[\s-]?\d{4}(?!\d)/],
  ['long_digits', /\b\d{10,}\b/],
  ['long_token', /\b[A-Za-z0-9][A-Za-z0-9_-]{31,}\b/]
];
export function scanPromptContent(content) {
  const value = String(content ?? '');
  return SENSITIVE.find(([, pattern]) => pattern.test(value))?.[0] ?? null;
}

// R8-OBS-01: the archive is pruned to the newest versions instead of growing forever
// with text that leaves the server on every provider call.
export const PROMPT_HISTORY_MAX = 20;
const pruneHistory = db => db.prepare(
  'DELETE FROM support_prompt_history WHERE version NOT IN (SELECT version FROM support_prompt_history ORDER BY version DESC LIMIT ?)'
).run(PROMPT_HISTORY_MAX);

// The active Prompt Mestre and its archive move together: archiving the current
// version and activating the next one are one transaction, so a failed write
// never leaves the history or the active version half saved.
export function savePrompt(db, content, now = new Date().toISOString()) {
  return db.transaction(() => {
    const previous = db.prepare('SELECT content,version FROM support_prompt WHERE id=1').get();
    const version = (previous?.version ?? 0) + 1;
    if (previous) db.prepare('INSERT INTO support_prompt_history VALUES (?,?,?) ON CONFLICT(version) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at').run(previous.version, previous.content, now);
    db.prepare('INSERT INTO support_prompt VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,version=excluded.version,updated_at=excluded.updated_at').run(content, version, now);
    pruneHistory(db);
    return { content, version, customized: true };
  })();
}

export function restorePrompt(db, target, now = new Date().toISOString()) {
  return db.transaction(() => {
    const old = db.prepare('SELECT content FROM support_prompt_history WHERE version=?').get(target);
    if (!old) return null;
    const current = db.prepare('SELECT content,version FROM support_prompt WHERE id=1').get();
    const version = (current?.version ?? 0) + 1;
    if (current) db.prepare('INSERT INTO support_prompt_history VALUES (?,?,?) ON CONFLICT(version) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at').run(current.version, current.content, now);
    db.prepare('INSERT INTO support_prompt VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,version=excluded.version,updated_at=excluded.updated_at').run(old.content, version, now);
    pruneHistory(db);
    return { content: old.content, version, customized: true };
  })();
}

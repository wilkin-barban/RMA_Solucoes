// The active Prompt Mestre and its archive move together: archiving the current
// version and activating the next one are one transaction, so a failed write
// never leaves the history or the active version half saved.
export function savePrompt(db, content, now = new Date().toISOString()) {
  return db.transaction(() => {
    const previous = db.prepare('SELECT content,version FROM support_prompt WHERE id=1').get();
    const version = (previous?.version ?? 0) + 1;
    if (previous) db.prepare('INSERT INTO support_prompt_history VALUES (?,?,?) ON CONFLICT(version) DO UPDATE SET content=excluded.content,updated_at=excluded.updated_at').run(previous.version, previous.content, now);
    db.prepare('INSERT INTO support_prompt VALUES (1,?,?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content,version=excluded.version,updated_at=excluded.updated_at').run(content, version, now);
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
    return { content: old.content, version, customized: true };
  })();
}

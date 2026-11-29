import { chmodSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

// Only backups created by this service are subject to retention.
export async function backupDatabase(db, directory) {
  const dir = resolve(directory);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  const path = join(dir, `trash-${new Date().toISOString().replaceAll(':', '-')}-${randomUUID()}.sqlite`);
  await db.backup(path);
  chmodSync(path, 0o600);
  const files = readdirSync(dir, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^trash-\d{4}-\d\d-\d\dT.*-[0-9a-f-]{36}\.sqlite$/.test(entry.name))
    .map(entry => entry.name).filter(name => name !== basename(path)).sort().reverse();
  // The current snapshot must never be discarded, even for identical timestamps.
  for (const file of files.slice(4)) unlinkSync(join(dir, file));
  return path;
}

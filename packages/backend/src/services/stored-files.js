import { rm, rmdir } from 'node:fs/promises';
import { dirname } from 'node:path';

// Bulk deletes (a part, an entry, the trash purge) remove rows inside a
// transaction; the files those rows pointed at are removed here, after the
// delete has committed, so a failed unlink can never leave a row referencing
// a file that is already gone. The single-photo and single-attachment
// deletes keep the opposite order on purpose: there the operator can retry
// while the row still exists.
//
// A failed unlink is logged and swallowed: the operation already succeeded
// and the alternative — failing it after the fact — would strand the panel
// in a state that never happened. What remains on disk is an orphan a
// future reconciliation can find, never a dangling reference.
export async function removeStoredFiles(log, storedPaths) {
  const directories = new Set();
  for (const storedPath of storedPaths) {
    if (!storedPath) continue;
    directories.add(dirname(storedPath));
    try { await rm(storedPath, { force: true }); }
    catch (error) { log?.warn({ err: error, storedPath }, 'stored file could not be removed after its row was deleted'); }
  }
  // rmdir only succeeds on an empty directory: a file that failed to unlink
  // keeps its directory, and a directory shared with live files is never
  // emptied by force.
  for (const directory of directories) {
    try { await rmdir(directory); } catch { /* not empty, or already gone */ }
  }
}

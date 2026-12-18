import { constants, closeSync, fstatSync, lstatSync, mkdirSync, openSync, realpathSync, renameSync, writeSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';

// One API process owns this directory; synchronous writes serialize its requests.
export function createAuditLog({ dir, maxBytes = 1024 * 1024 }) {
  if (!isAbsolute(dir) || !Number.isSafeInteger(maxBytes) || maxBytes < 256) throw new Error('Invalid audit configuration');
  try { mkdirSync(dir, { mode: 0o700 }); } catch (error) { if (error.code !== 'EEXIST') throw error; }
  const stat = lstatSync(dir);
  if (!stat.isDirectory() || stat.isSymbolicLink() || realpathSync(dir) !== resolve(dir) || (stat.mode & 0o077) || stat.uid !== process.getuid()) throw new Error('Unsafe audit directory');
  const current = join(dir, 'api.log');
  const previous = join(dir, 'api.1.log');
  const flags = constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | constants.O_NOFOLLOW;
  function openCurrent() {
    const fd = openSync(current, flags, 0o600);
    const info = fstatSync(fd);
    if (!info.isFile() || info.nlink !== 1 || (info.mode & 0o077) || info.uid !== process.getuid()) { closeSync(fd); throw new Error('Unsafe audit file'); }
    return { fd, size: info.size };
  }
  return {
    record({ status, method, correlationId, client }) {
      if (!Number.isInteger(status) || status < 500 || status > 599) return;
      const safeMethod = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method) ? method : 'OTHER';
      // Fase 0.2: the failing request also records which application it came from and its
      // correlation id, so a 5xx in this log can be followed back to one exact operation.
      // Both stay bounded metadata: client is a closed enum and the id a validated token.
      const event = { time: new Date().toISOString(), source: 'api', status, method: safeMethod };
      if (client === 'android' || client === 'web') event.client = client;
      if (typeof correlationId === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{7,127}$/.test(correlationId)) event.correlationId = correlationId;
      const line = JSON.stringify(event) + '\n';
      let file = openCurrent();
      try {
        if (file.size + Buffer.byteLength(line) > maxBytes) {
          closeSync(file.fd);
          file = null;
          renameSync(current, previous);
          file = openCurrent();
        }
        writeSync(file.fd, line);
      } finally { if (file) closeSync(file.fd); }
    }
  };
}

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
    record({ status, method }) {
      if (!Number.isInteger(status) || status < 500 || status > 599) return;
      const safeMethod = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'].includes(method) ? method : 'OTHER';
      const line = JSON.stringify({ time: new Date().toISOString(), source: 'api', status, method: safeMethod }) + '\n';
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

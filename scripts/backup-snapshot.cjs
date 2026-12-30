#!/usr/bin/env node
// backup-snapshot.cjs — snapshot consistente y autoverificado del volumen
// rma-data para el respaldo automático (scripts/backup-rma.sh).
//
// Se ejecuta dentro de un contenedor efímero de la imagen de la API, con el
// volumen montado en solo lectura (BACKUP_SRC, def. /src) y el directorio del
// conjunto en escritura (BACKUP_DST, def. /dst). La API NO se detiene: el
// snapshot usa la API de backup de SQLite (better-sqlite3 `db.backup()`),
// segura en línea con WAL activo.
//
// Produce en BACKUP_DST:
//   data/rma.db          snapshot verificado (integrity_check + FK)
//   data/photos/**       fotos y adjuntos referenciados por el snapshot
//   trash/*.sqlite       snapshots de papelera existentes (sin purgar)
//   manifiesto.json      esquema rma.volume-backup/v1 con conteos y SHA-256
// Falla (exit != 0) si el snapshot no verifica o si alguna referencia
// `stored_path` del snapshot no tiene su archivo en el conjunto.
// Conteos, referencias y user_version se calculan sobre el snapshot ya
// verificado; las fotos se copian y concilian contra esas referencias.
// No imprime datos de negocio: solo nombres, tamaños, conteos y hashes.

'use strict';
const Database = require('/app/node_modules/better-sqlite3');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = process.env.BACKUP_SRC || '/src';
const DST = process.env.BACKUP_DST || '/dst';
const log = (...a) => { try { fs.writeSync(1, a.join(' ') + '\n'); } catch { /* salida cerrada */ } };
const die = (c, m) => { log(`FALLO ${c}: ${m}`); process.exit(c); };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else if (e.isFile()) out.push(path.relative(base, p));
  }
  return out.sort();
}

function refsDe(db) {
  const refs = [];
  const tablas = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(r => r.name);
  for (const t of tablas) {
    const cols = db.pragma(`table_info("${t}")`).map(c => c.name);
    if (!cols.includes('stored_path')) continue;
    for (const r of db.prepare(`SELECT stored_path FROM "${t}"`).all()) if (r.stored_path) refs.push({ t, p: r.stored_path });
  }
  return refs;
}
// /app/data/photos/<resto> -> <resto>
const rel = (p) => { const m = '/photos/'; const i = p.indexOf(m); return i >= 0 ? p.slice(i + m.length) : path.basename(p); };

(async () => {
  fs.mkdirSync(path.join(DST, 'data'), { recursive: true, mode: 0o700 });
  const dbSrc = path.join(SRC, 'rma.db');
  const dbDst = path.join(DST, 'data', 'rma.db');
  if (fs.existsSync(dbDst)) die(11, 'el snapshot ya existe en el destino');

  const db = new Database(dbSrc, { readonly: true });

  // 1. snapshot consistente en línea (sin detener la API)
  const tmp = dbDst + '.tmp-' + crypto.randomUUID();
  await db.backup(tmp);
  db.close();
  // El manifiesto describe el snapshot, no la base viva que siguió cambiando:
  // conteos, user_version y referencias se leen de la copia ya verificada.
  const vd = fs.mkdtempSync('/tmp/verif-');
  fs.copyFileSync(tmp, path.join(vd, 'c.sqlite'));
  const chk = new Database(path.join(vd, 'c.sqlite'), { readonly: true });
  const integ = chk.pragma('integrity_check', { simple: true });
  const fk = chk.pragma('foreign_key_check').length;
  let uv = 0, refs = [], conteos = {};
  if (integ === 'ok' && fk === 0) {
    uv = chk.pragma('user_version', { simple: true });
    refs = refsDe(chk);
    conteos = Object.fromEntries(chk.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()
      .map(r => [r.name, chk.prepare(`SELECT count(*) c FROM "${r.name.replace(/"/g, '""')}"`).get().c]));
  }
  chk.close(); fs.rmSync(vd, { recursive: true, force: true });
  if (integ !== 'ok' || fk !== 0) { fs.rmSync(tmp, { force: true }); die(10, `snapshot inválido (integrity=${integ} fk=${fk})`); }
  fs.renameSync(tmp, dbDst);
  fs.chmodSync(dbDst, 0o600);
  log(`  SQLite      ${path.basename(dbDst)} · ${fs.statSync(dbDst).size} bytes · integridad ${integ} · fk ${fk} · user_version ${uv}`);

  // 2. fotos y adjuntos: copiar exactamente lo referenciado por el snapshot y
  // conciliar contra esas referencias (una escritura concurrente no altera el conjunto).
  const fotosSrc = path.join(SRC, 'photos');
  const fotosDst = path.join(DST, 'data', 'photos');
  const fotosCopiadas = new Set();
  const faltan = [];
  for (const r of refs) {
    const relative = rel(r.p);
    if (fotosCopiadas.has(relative)) continue;
    const origen = path.join(fotosSrc, relative);
    const destino = path.join(fotosDst, relative);
    if (!fs.existsSync(origen)) { faltan.push(r); continue; }
    fs.mkdirSync(path.dirname(destino), { recursive: true, mode: 0o700 });
    try { fs.copyFileSync(origen, destino); }
    catch (e) {
      if (e.code === 'ENOENT') { faltan.push(r); continue; }
      throw e;
    }
    fs.chmodSync(destino, 0o600);
    fotosCopiadas.add(relative);
  }
  log(`  fotos       ${fotosCopiadas.size} copiadas (referenciadas por el snapshot)`);

  // 3. snapshots de papelera existentes, sin purgar
  const trashSrc = path.join(SRC, 'backups');
  let trash = [];
  try {
    trash = fs.readdirSync(trashSrc).filter(f => /^trash-.*\.sqlite$/.test(f));
    if (trash.length) {
      fs.mkdirSync(path.join(DST, 'trash'), { recursive: true, mode: 0o700 });
      for (const f of trash) { const d = path.join(DST, 'trash', f); fs.copyFileSync(path.join(trashSrc, f), d); fs.chmodSync(d, 0o600); }
    }
  } catch (e) { log(`  papelera    no legible (${e.code}); se registra como exclusión`); }
  log(`  papelera    ${trash.length} snapshots copiados (sin purgar)`);

  // 4. conciliación base -> archivos
  const manifiesto = {
    schema: 'rma.volume-backup/v1',
    created_at: new Date().toISOString(),
    mode: 'online',
    api_paused: false,
    database: { archivo: 'data/rma.db', sha256: sha(dbDst), bytes: fs.statSync(dbDst).size, user_version: uv, integridad: integ, foreign_key_violations: fk, conteos },
    photos: walk(fotosDst).map(r => { const f = path.join(fotosDst, r); return { path: 'data/photos/' + r, sha256: sha(f), bytes: fs.statSync(f).size }; }),
    trash: trash.map(f => { const p = path.join(DST, 'trash', f); return { path: 'trash/' + f, sha256: sha(p), bytes: fs.statSync(p).size }; }),
    referencias: { total: refs.length, faltantes: faltan.length },
    exclusiones: ['volúmenes rma-audit y rma-audit-web (logs de infraestructura, no datos de negocio)',
                  'pre-deploy-*.db, app-release* y release-snapshots de /app/data/backups (respaldos de despliegue, fuera del conjunto)'],
  };
  fs.writeFileSync(path.join(DST, 'manifiesto.json'), JSON.stringify(manifiesto, null, 2), { mode: 0o600 });

  if (faltan.length) { log(`  CONCILIACIÓN: ${faltan.length} referencia(s) sin archivo → conjunto NO restaurable`); die(10, 'referencias rotas'); }
  log(`  conciliación ${refs.length} referencias · todas presentes`);
  log(`  manifiesto  manifiesto.json · ${manifiesto.photos.length} fotos · ${manifiesto.trash.length} trash`);
  process.exit(0);
})().catch(e => die(12, e.message));

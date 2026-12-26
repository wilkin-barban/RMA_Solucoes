import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { z } from 'zod';
import { backupDatabase } from '../services/backup.js';
import { auditContext } from '../services/request-context.js';
import { removeStoredFiles } from '../services/stored-files.js';

export function registerTrash(app, { db, config }) {
  // Every row that points at a contract dies with it, deepest first: a leftover notification
  // used to abort the whole purge with a foreign-key error while the panel only said that the
  // operation could not be completed. Entry and closing children cascade from their parent.
  const purgeContract = id => {
    db.prepare('DELETE FROM notifications WHERE contract_id = ?').run(id);
    // The per-user mailbox (user_notifications) points at the contract and at its
    // closings with plain foreign keys, so its rows die first too: leaving them
    // aborted the purge, and nulling the reference would keep a notice whose
    // navigation target no longer exists.
    db.prepare('DELETE FROM user_notifications WHERE contract_id = ?').run(id);
    db.prepare(`DELETE FROM user_notifications WHERE closing_id IN
      (SELECT id FROM monthly_closings WHERE contract_id = ?)`).run(id);
    // Parts (and their photos) reference entries without cascade, so they
    // die before the entries or the purge aborts on the foreign key.
    db.prepare(`DELETE FROM part_photos WHERE part_id IN
      (SELECT p.id FROM parts p JOIN service_entries e ON e.id = p.entry_id WHERE e.contract_id = ?)`).run(id);
    db.prepare(`DELETE FROM parts WHERE entry_id IN
      (SELECT id FROM service_entries WHERE contract_id = ?)`).run(id);
    db.prepare('DELETE FROM service_entries WHERE contract_id = ?').run(id);
    db.prepare('DELETE FROM monthly_closings WHERE contract_id = ?').run(id);
    db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(id);
    db.prepare('DELETE FROM contracts WHERE id = ?').run(id);
  };
  // A client cannot outlive its equipment, parts or notifications either.
  const purgeClientRows = id => {
    db.prepare('DELETE FROM notifications WHERE client_id = ?').run(id);
    // Mailbox notices addressed to the client die with it, for the same reason
    // as in purgeContract; its contracts' notices are handled there.
    db.prepare('DELETE FROM user_notifications WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM part_photos WHERE part_id IN (SELECT id FROM parts WHERE client_id = ?)').run(id);
    db.prepare('DELETE FROM parts WHERE client_id = ?').run(id);
    db.prepare('DELETE FROM equipments WHERE client_id = ?').run(id);
  };
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);
    api.get('/audit', async (request, reply) => {
      const query = z.strictObject({ limit: z.coerce.number().int().min(1).max(1000).default(100), offset: z.coerce.number().int().min(0).max(100000).default(0) }).safeParse(request.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid_request', issues: query.error.issues });
      return db.prepare(`SELECT a.id, a.entity, a.entity_id AS entityId, a.action, u.name AS actor, a.created_at AS createdAt
        FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.rowid DESC LIMIT ? OFFSET ?`).all(query.data.limit, query.data.offset);
    });
    api.post('/trash/purge', async (request, reply) => {
      const parsed = z.strictObject({ kind: z.enum(['clients', 'contracts', 'all']) }).safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const { kind } = parsed.data;
      // A trashed client can only be emptied once it holds no live contract; contracts in the
      // trash travel with it, because a contract cannot outlive its client.
      const blocked = () => kind !== 'contracts' && db.prepare(`SELECT 1 FROM clients cl JOIN contracts c ON c.client_id = cl.id
        WHERE cl.deleted_at IS NOT NULL AND c.deleted_at IS NULL LIMIT 1`).get();
      if (blocked()) return reply.code(409).send({ error: 'purge_blocked' });
      const pending = kind === 'clients' ? db.prepare('SELECT count(*) AS n FROM clients WHERE deleted_at IS NOT NULL').get().n
        : kind === 'contracts' ? db.prepare('SELECT count(*) AS n FROM contracts WHERE deleted_at IS NOT NULL').get().n
          : db.prepare('SELECT count(*) AS n FROM clients WHERE deleted_at IS NOT NULL').get().n + db.prepare('SELECT count(*) AS n FROM contracts WHERE deleted_at IS NOT NULL').get().n;
      if (pending === 0) return { removed: { clients: 0, contracts: 0 }, backup: null };
      // A write between backup and the immediate transaction would otherwise let
      // the purge remove data absent from its backup. Detect both local and other
      // connection writes and retry with a fresh snapshot.
      for (let attempt = 0; attempt < 3; attempt++) {
        const revision = db.prepare('SELECT total_changes() AS changes').get().changes;
        const externalRevision = db.pragma('data_version', { simple: true });
        const backup = await backupDatabase(db, config.backupDir ?? '/app/data/backups');
        let result;
        let purgedFiles = [];
        try {
          result = db.transaction(() => {
            if (revision !== db.prepare('SELECT total_changes() AS changes').get().changes || externalRevision !== db.pragma('data_version', { simple: true })) return 'retry';
            if (blocked()) return null;
            const clients = kind === 'contracts' ? [] : db.prepare('SELECT id FROM clients WHERE deleted_at IS NOT NULL').all();
            // Client-only purges include only trashed contracts that belong to trashed clients.
            // The other modes empty the contracts section, but none may touch a live contract.
            const contracts = kind === 'clients'
              ? db.prepare(`SELECT c.id FROM contracts c JOIN clients cl ON cl.id = c.client_id
                  WHERE c.deleted_at IS NOT NULL AND cl.deleted_at IS NOT NULL`).all()
              : db.prepare('SELECT id FROM contracts WHERE deleted_at IS NOT NULL').all();
            // The stored files of everything this purge deletes: the rows go
            // inside the transaction, the files right after it commits
            // (services/stored-files.js). They are collected before any
            // delete, because afterwards the paths are gone with their rows.
            const contractIds = contracts.map(row => row.id);
            const clientIds = clients.map(row => row.id);
            if (contractIds.length) {
              const marks = contractIds.map(() => '?').join(',');
              purgedFiles.push(...db.prepare(`SELECT ph.stored_path FROM part_photos ph JOIN parts p ON p.id = ph.part_id
                WHERE p.entry_id IN (SELECT id FROM service_entries WHERE contract_id IN (${marks}))`).all(...contractIds).map(row => row.stored_path));
              purgedFiles.push(...db.prepare(`SELECT a.stored_path FROM entry_attachments a JOIN service_entries e ON e.id = a.entry_id
                WHERE e.contract_id IN (${marks})`).all(...contractIds).map(row => row.stored_path));
            }
            if (clientIds.length) {
              const marks = clientIds.map(() => '?').join(',');
              purgedFiles.push(...db.prepare(`SELECT ph.stored_path FROM part_photos ph JOIN parts p ON p.id = ph.part_id
                WHERE p.client_id IN (${marks})`).all(...clientIds).map(row => row.stored_path));
            }
            const audit = db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at, client_origin, correlation_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
            const { clientOrigin, correlationId } = auditContext(request);
            const time = new Date().toISOString();
            for (const { id } of contracts) {
              purgeContract(id);
              audit.run(randomUUID(), 'contract', id, 'contract.purged', request.user.sub, time, clientOrigin, correlationId);
            }
            for (const { id } of clients) {
              purgeClientRows(id);
              db.prepare('DELETE FROM clients WHERE id = ?').run(id);
              audit.run(randomUUID(), 'client', id, 'client.purged', request.user.sub, time, clientOrigin, correlationId);
            }
            return { clients: clients.length, contracts: contracts.length };
          }).immediate();
        } catch (error) {
          // The transaction rolled back, so the trash is exactly as it was: say that, and name the
          // action, instead of the old catch-all that hid the foreign-key failure behind "tente novamente".
          request.log.error({ err: error }, 'trash purge failed');
          return reply.code(500).send({ error: 'purge_failed' });
        }
        if (result === 'retry') { try { unlinkSync(backup); } catch { /* snapshot already gone */ } continue; }
        if (!result) return reply.code(409).send({ error: 'purge_blocked' });
        await removeStoredFiles(request.log, purgedFiles);
        return { removed: result, backup };
      }
      return reply.code(503).send({ error: 'backup_stale' });
    });
  }, { prefix: '/api' });
}

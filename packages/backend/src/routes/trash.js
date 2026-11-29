import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { z } from 'zod';
import { backupDatabase } from '../services/backup.js';

export function registerTrash(app, { db, config }) {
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
      const blocked = () => kind !== 'contracts' && db.prepare(`SELECT 1 FROM clients cl JOIN contracts c ON c.client_id = cl.id
        WHERE cl.deleted_at IS NOT NULL AND (? = 'clients' OR c.deleted_at IS NULL) LIMIT 1`).get(kind);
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
        const result = db.transaction(() => {
          if (revision !== db.prepare('SELECT total_changes() AS changes').get().changes || externalRevision !== db.pragma('data_version', { simple: true })) return 'retry';
          if (blocked()) return null;
          const contracts = kind === 'clients' ? [] : db.prepare('SELECT id FROM contracts WHERE deleted_at IS NOT NULL').all();
          const clients = kind === 'contracts' ? [] : db.prepare('SELECT id FROM clients WHERE deleted_at IS NOT NULL').all();
          const audit = db.prepare('INSERT INTO audit_events (id, entity, entity_id, action, actor_id, created_at) VALUES (?, ?, ?, ?, ?, ?)');
          const time = new Date().toISOString();
          for (const { id } of contracts) {
            db.prepare('DELETE FROM rate_schedules WHERE contract_id = ?').run(id);
            db.prepare('DELETE FROM contracts WHERE id = ?').run(id);
            audit.run(randomUUID(), 'contract', id, 'contract.purged', request.user.sub, time);
          }
          for (const { id } of clients) {
            db.prepare('DELETE FROM clients WHERE id = ?').run(id);
            audit.run(randomUUID(), 'client', id, 'client.purged', request.user.sub, time);
          }
          return { clients: clients.length, contracts: contracts.length };
        }).immediate();
        if (result === 'retry') { try { unlinkSync(backup); } catch { /* snapshot already gone */ } continue; }
        if (!result) return reply.code(409).send({ error: 'purge_blocked' });
        return { removed: result, backup };
      }
      return reply.code(503).send({ error: 'backup_stale' });
    });
  }, { prefix: '/api' });
}

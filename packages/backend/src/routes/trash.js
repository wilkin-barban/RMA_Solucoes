import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { backupDatabase } from '../services/backup.js';

export function registerTrash(app, { db, config }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);
    api.get('/audit', async (request, reply) => {
      const parsed = z.coerce.number().int().min(1).max(1000).default(100).safeParse(request.query.limit);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      return db.prepare(`SELECT a.id, a.entity, a.entity_id AS entityId, a.action, u.name AS actor, a.created_at AS createdAt
        FROM audit_events a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.created_at DESC, a.rowid DESC LIMIT ?`).all(parsed.data);
    });
    api.post('/trash/purge', async (request, reply) => {
      const parsed = z.strictObject({ kind: z.enum(['clients', 'contracts', 'all']) }).safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'invalid_request', issues: parsed.error.issues });
      const { kind } = parsed.data;
      const blocked = () => kind !== 'contracts' && db.prepare(`SELECT 1 FROM clients cl JOIN contracts c ON c.client_id = cl.id
        WHERE cl.deleted_at IS NOT NULL AND (? = 'clients' OR c.deleted_at IS NULL) LIMIT 1`).get(kind);
      if (blocked()) return reply.code(409).send({ error: 'purge_blocked' });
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
        if (result === 'retry') continue;
        if (!result) return reply.code(409).send({ error: 'purge_blocked' });
        return { removed: result, backup };
      }
      return reply.code(503).send({ error: 'backup_stale' });
    });
  }, { prefix: '/api' });
}

import { z } from 'zod';
import { mapNotification, refreshNotifications } from '../services/notifications.js';
import { syncNotificationInbox } from '../services/notification-inbox.js';

const idParam = z.object({ id: z.uuid() });
const listQuery = z.strictObject({ includeDismissed: z.enum(['true', 'false']).optional() });

export function registerNotifications(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/notifications', async (request, reply) => {
      const query = listQuery.safeParse(request.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid_request', issues: query.error.issues });
      const includeDismissed = query.data.includeDismissed === 'true';
      const rows = db.prepare(
        `SELECT * FROM notifications WHERE resolved_at IS NULL ${includeDismissed ? '' : 'AND dismissed_at IS NULL'}
         ORDER BY CASE severity WHEN 'danger' THEN 0 ELSE 1 END, updated_at DESC, rowid DESC`
      ).all();
      return rows.map(mapNotification);
    });

    // The scheduler calls the same refresh; exposing it lets an administrator force an update
    // without waiting for the daily run.
    api.post('/notifications/refresh', async () => {
      const count = refreshNotifications(db);
      // Fase 0.3: the same refresh also sweeps the per-user mailbox, so web usage keeps
      // it as fresh as the radar. Guarded and invisible in the answer: the web contract
      // of this route does not change.
      try { syncNotificationInbox(db); } catch { /* the mailbox is a side record */ }
      return { refreshed: count };
    });

    api.patch('/notifications/:id/dismiss', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      const result = db.prepare('UPDATE notifications SET dismissed_at = ? WHERE id = ? AND dismissed_at IS NULL').run(new Date().toISOString(), params.data.id);
      if (!result.changes) return reply.code(404).send({ error: 'not_found' });
      return mapNotification(db.prepare('SELECT * FROM notifications WHERE id = ?').get(params.data.id));
    });
  }, { prefix: '/api' });
}

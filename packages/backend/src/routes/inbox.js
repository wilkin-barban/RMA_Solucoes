import { z } from 'zod';
import { syncNotificationInbox, mapInboxItem } from '../services/notification-inbox.js';

// Fase 0.3: the per-user mailbox endpoints. They live at /api/inbox, NOT at
// /api/notifications: that path is the web panel's condition list (a bare array of the
// currently open conditions, dismissed and resolved from the panel) and the web depends
// on its exact shape. The mailbox has its own shape — an object with the page of items
// and the caller's unread count — and its own lifecycle (read, not dismissed/resolved).
const idParam = z.object({ id: z.uuid() });
const listQuery = z.strictObject({
  afterId: z.uuid().optional(),
  beforeId: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional()
}).refine(value => !(value.afterId && value.beforeId), { message: 'afterId and beforeId are mutually exclusive' });

export function registerInbox(app, { db }) {
  app.register(async api => {
    api.addHook('onRequest', app.authenticate);

    api.get('/inbox', async (request, reply) => {
      const query = listQuery.safeParse(request.query);
      if (!query.success) return reply.code(400).send({ error: 'invalid_request', issues: query.error.issues });
      // Listing sweeps first (idempotent), so a fact created from the web a second ago is
      // already here; a failed sweep must not break the read of what is stored.
      try { syncNotificationInbox(db); } catch { /* the stored mailbox is still readable */ }
      const userId = request.user.sub;
      const limit = query.data.limit ?? 50;
      const cursorId = query.data.afterId ?? query.data.beforeId;
      let cursor = null;
      if (cursorId) {
        cursor = db.prepare('SELECT created_at, rowid FROM user_notifications WHERE id = ? AND user_id = ?').get(cursorId, userId);
        if (!cursor) return reply.code(400).send({ error: 'invalid_request', issues: [{ path: [query.data.afterId ? 'afterId' : 'beforeId'], message: 'Unknown cursor' }] });
      }
      // The listing order is (created_at, rowid); the cursor cuts on that same pair,
      // because a fact's own moment need not match its insertion order.
      const order = 'ORDER BY created_at DESC, rowid DESC';
      const rows = !cursor
        ? db.prepare(`SELECT * FROM user_notifications WHERE user_id = ? ${order} LIMIT ?`).all(userId, limit)
        : query.data.afterId
          ? db.prepare(`SELECT * FROM user_notifications WHERE user_id = ? AND (created_at > ? OR (created_at = ? AND rowid > ?)) ${order} LIMIT ?`).all(userId, cursor.created_at, cursor.created_at, cursor.rowid, limit)
          : db.prepare(`SELECT * FROM user_notifications WHERE user_id = ? AND (created_at < ? OR (created_at = ? AND rowid < ?)) ${order} LIMIT ?`).all(userId, cursor.created_at, cursor.created_at, cursor.rowid, limit);
      const unreadCount = db.prepare('SELECT count(*) AS n FROM user_notifications WHERE user_id = ? AND read_at IS NULL').get(userId).n;
      return { items: rows.map(mapInboxItem), unreadCount };
    });

    // Reading is scoped to the caller: an id that belongs to another user is
    // indistinguishable from one that does not exist.
    api.post('/inbox/:id/read', async (request, reply) => {
      const params = idParam.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: 'invalid_request', issues: params.error.issues });
      db.prepare('UPDATE user_notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?')
        .run(new Date().toISOString(), params.data.id, request.user.sub);
      const row = db.prepare('SELECT * FROM user_notifications WHERE id = ? AND user_id = ?').get(params.data.id, request.user.sub);
      if (!row) return reply.code(404).send({ error: 'not_found' });
      return mapInboxItem(row);
    });

    api.post('/inbox/read-all', async (request) => {
      const result = db.prepare('UPDATE user_notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
        .run(new Date().toISOString(), request.user.sub);
      return { updated: result.changes, unreadCount: 0 };
    });
  }, { prefix: '/api' });
}

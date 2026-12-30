/**
 * Retention for expired refresh tokens. Active sessions are never touched:
 * a row is only eligible once it expired before the cutoff and, when it was
 * revoked, its revocation is also past the cutoff. Rows that recorded a
 * reuse incident stay as evidence regardless of age.
 */
export const REFRESH_TOKEN_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export function pruneRefreshTokens(db, now = Date.now(), retentionDays = REFRESH_TOKEN_RETENTION_DAYS) {
  const cutoff = new Date(now - retentionDays * DAY_MS).toISOString();
  const result = db.prepare(`
    DELETE FROM refresh_tokens
    WHERE expires_at <= ?
      AND (revoked_at IS NULL OR revoked_at <= ?)
      AND reuse_detected_at IS NULL
  `).run(cutoff, cutoff);
  return { deleted: result.changes, retentionDays, cutoff };
}

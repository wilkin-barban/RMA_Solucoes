import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createAuditLog } from './services/audit-log.js';
import { refreshNotifications } from './services/notifications.js';
import { syncNotificationInbox } from './services/notification-inbox.js';
import { pruneRefreshTokens } from './services/refresh-token-maintenance.js';

const config = loadConfig();
const audit = config.auditDir ? createAuditLog({ dir: config.auditDir }) : undefined;
const app = buildApp({ config, audit });
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

// Daily notification refresh. It runs once at boot so a restarted server never waits a day to
// surface an overdue charge, and its failure is logged without taking the API down.
const REFRESH_MS = 24 * 60 * 60 * 1000;
const runRefresh = () => {
  try { refreshNotifications(app.db); }
  catch (error) { app.log.error({ err: error }, 'notification refresh failed'); }
  try { syncNotificationInbox(app.db); }
  catch (error) { app.log.error({ err: error }, 'notification inbox sync failed'); }
  try {
    const pruned = pruneRefreshTokens(app.db);
    app.log.info(
      { refreshTokensPruned: pruned.deleted, retentionDays: pruned.retentionDays, cutoff: pruned.cutoff },
      'refresh token maintenance completed',
    );
  } catch (error) { app.log.error({ err: error }, 'refresh token maintenance failed'); }
};
runRefresh();
setInterval(runRefresh, REFRESH_MS).unref();

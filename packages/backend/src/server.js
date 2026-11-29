import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { createAuditLog } from './services/audit-log.js';

const config = loadConfig();
const audit = config.auditDir ? createAuditLog({ dir: config.auditDir }) : undefined;
const app = buildApp({ config, audit });
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

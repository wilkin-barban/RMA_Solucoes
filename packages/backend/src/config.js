const MIN_SECRET = 32;

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const secret = env.JWT_SECRET ?? '';
  if (production && secret.length < MIN_SECRET) {
    throw new Error(`JWT_SECRET must have at least ${MIN_SECRET} characters in production`);
  }
  return {
    production,
    host: env.HOST ?? '0.0.0.0',
    port: Number(env.PORT ?? 3000),
    databasePath: env.DATABASE_PATH ?? 'data/rma.db',
    photosDir: env.PHOTOS_DIR ?? 'data/photos',
    appReleaseDir: env.APP_RELEASE_DIR ?? 'data/app-release',
    auditDir: env.AUDIT_DIR ?? '',
    backupDir: env.BACKUP_DIR ?? '/app/data/backups',
    jwtSecret: secret || 'development-only-secret-not-for-production',
    accessTokenTtl: env.ACCESS_TOKEN_TTL ?? '15m',
    refreshDays: Number(env.REFRESH_TOKEN_DAYS ?? 30),
    sessionHours: Number(env.SESSION_HOURS ?? 8),
    supportAdminIds: (env.SUPPORT_ADMIN_IDS ?? '').split(',').map(id => id.trim()).filter(Boolean),
    supportMasterKey: env.SUPPORT_MASTER_KEY ?? '',
    seedEmail: env.SEED_EMAIL ?? '',
    seedPassword: env.SEED_PASSWORD ?? ''
  };
}

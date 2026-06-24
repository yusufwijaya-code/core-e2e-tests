/**
 * Local-only guard.
 *
 * This suite must NEVER run against staging or production. The guard inspects the
 * configured base URL and throws if it is not localhost / 127.0.0.1.
 */
export function assertLocalOnly(url: string | undefined): void {
  if (!url) {
    throw new Error('[GUARD] FNB_BASE_URL is not set. Create .env.local from .env.local.example.');
  }
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(url);
  if (!isLocal) {
    throw new Error(
      `[GUARD] FNB_BASE_URL is not local: "${url}". ` +
        'This suite is LOCAL ONLY and has been aborted to protect shared environments.',
    );
  }
}

/**
 * Database guard. Refuses to operate on a database whose name does not contain "test",
 * so a misconfigured .env.local cannot wipe a real tenant database.
 */
export function assertTestDatabase(dbName: string | undefined): void {
  if (!dbName || !/test/i.test(dbName)) {
    throw new Error(
      `[GUARD] DB_NAME "${dbName ?? ''}" does not contain "test". ` +
        'Refusing to reset a non-test database.',
    );
  }
}

import type { FullConfig } from '@playwright/test';
import * as dotenv from 'dotenv';
import { restoreBaseline } from './db';

dotenv.config({ path: '.env.local' });

/**
 * Runs once before the whole suite.
 * Restores the baseline database only when RESET_DB=true, otherwise it is a no-op.
 */
export default async function globalSetup(_config: FullConfig): Promise<void> {
  if (process.env.RESET_DB === 'true') {
    await restoreBaseline();
  } else {
    console.log('[global-setup] RESET_DB != true — skipping database restore.');
  }
}

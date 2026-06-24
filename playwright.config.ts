import { defineConfig } from '@playwright/test';
import * as dotenv from 'dotenv';
import { assertLocalOnly } from './src/guard';

// Load local configuration (gitignored).
dotenv.config({ path: '.env.local' });

const rawBaseURL = process.env.FNB_BASE_URL;

// Abort immediately if the target is not local.
assertLocalOnly(rawBaseURL);

// Ensure a trailing slash so relative goto() paths (without a leading slash) resolve
// UNDER the project path, e.g. base "http://localhost/fnb-backend/" + "site/login"
// => "http://localhost/fnb-backend/site/login". Without the trailing slash, a path
// starting with "/" would drop the "/fnb-backend" prefix.
const baseURL = rawBaseURL!.endsWith('/') ? rawBaseURL! : `${rawBaseURL}/`;

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  // Retries help with UI flakiness (modals / blockUI overlays / AJAX).
  retries: 1,
  // One worker by default: shared local tenant data is not safe for parallel writes.
  workers: 1,
  fullyParallel: false,
  globalSetup: './src/fixtures/global-setup.ts',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    // Always record artifacts (not only on failure). Heavier on disk/time, but every
    // run produces a viewable video + trace + screenshots in the HTML report.
    trace: 'on',
    screenshot: 'on',
    video: 'on',
  },
});

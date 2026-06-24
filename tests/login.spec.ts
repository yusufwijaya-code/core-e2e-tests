import { test, expect } from '@playwright/test';
import { LoginPage } from '../src/pages/LoginPage';

test.describe('Authentication (local)', () => {
  test('authorizer can log in', async ({ page }) => {
    await new LoginPage(page).login(
      process.env.QA_AUTHORIZER_USER!,
      process.env.QA_AUTHORIZER_PASS!,
    );
    // Success = no longer on the login page.
    await expect(page).not.toHaveURL(/\/site\/login/);
  });
});

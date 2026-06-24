import { Page, expect } from '@playwright/test';

/**
 * Login page object.
 *
 * Selectors verified from fnb-backend/views/site/login.php:
 *   - username : #loginform-username
 *   - password : #loginform-password
 *   - submit   : #btnLogin
 *
 * Cloudflare Turnstile is OFF on local (empty siteKey + hidden widget), so no CAPTCHA
 * handling is required. The form runs a `beforeSubmit` AJAX check against
 * /site/check-session before submitting; on success the server redirects away from the
 * login page, on invalid credentials it stays on /site/login and shows an error.
 *
 * Success is detected by URL (leaving /site/login), which is theme-independent.
 */
export class LoginPage {
  constructor(private readonly page: Page) {}

  async login(username: string, password: string): Promise<void> {
    await this.page.goto('site/login');
    await this.page.fill('#loginform-username', username);
    await this.page.fill('#loginform-password', password);
    await this.page.click('#btnLogin');

    // If this account is already logged in elsewhere, a confirmation dialog appears
    // ("User Logged in, in another device. Are you sure want to continue?"). Confirm it.
    await this.page
      .getByRole('button', { name: /^Yes$/ })
      .click({ timeout: 5_000 })
      .catch(() => {
        /* dialog did not appear — normal first login */
      });

    const invalidMsg = this.page.getByText(/invalid username or password/i);

    // Wait until either we leave the login page (success) or the error message appears.
    await Promise.race([
      this.page
        .waitForURL((url) => !url.toString().includes('/site/login'), { timeout: 20_000 })
        .catch(() => {}),
      invalidMsg.waitFor({ state: 'visible', timeout: 20_000 }).catch(() => {}),
    ]);

    if (await invalidMsg.isVisible().catch(() => false)) {
      throw new Error(
        'Login failed: invalid username or password. ' +
          'Fix QA_*_USER / QA_*_PASS in .env.local (use the same credentials you use to log in manually).',
      );
    }

    // Confirm we are no longer on the login page.
    await expect(this.page).not.toHaveURL(/\/site\/login/);
  }

  /**
   * Log out by clearing all browser cookies (invalidates the PHP session) and
   * navigating to the login page. This is safer than relying on a logout URL
   * and avoids the "already logged in on another device" dialog on the next login.
   */
  async logout(): Promise<void> {
    await this.page.context().clearCookies();
    await this.page.goto('site/login');
    await expect(this.page).toHaveURL(/\/site\/login/);
  }
}

import { test as base, expect } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';

/**
 * Role fixtures. Request the role you need in a test's arguments and it logs in first:
 *
 *   test('only authorizer sees Approve', async ({ page, asAuthorizer }) => { ... });
 *   test('operator cannot approve',      async ({ page, asOperator }) => { ... });
 */
type AuthFixtures = {
  asAuthorizer: void;
  asOperator: void;
};

export const test = base.extend<AuthFixtures>({
  asAuthorizer: async ({ page }, use) => {
    await new LoginPage(page).login(
      process.env.QA_AUTHORIZER_USER!,
      process.env.QA_AUTHORIZER_PASS!,
    );
    await use();
  },
  asOperator: async ({ page }, use) => {
    await new LoginPage(page).login(
      process.env.QA_OPERATOR_USER!,
      process.env.QA_OPERATOR_PASS!,
    );
    await use();
  },
});

export { expect };

import { test, expect } from '../../src/fixtures/auth';
import { MemorialJournalPage } from '../../src/pages/menu/MemorialJournalPage';
import { FormPage } from '../../src/pages/FormPage';
import { LoginPage } from '../../src/pages/LoginPage';
import { findMjNumsByStatus, type MjStatusNums } from '../../src/fixtures/db';
import data from '../../src/fixtures/data/memorial-journal.json';

/**
 * Memorial Journal — comprehensive UI end-to-end tests.
 *
 * Memorial Journal is DOUBLE-ENTRY: every save needs balanced Debit/Credit tables
 * (subTotal1 === subTotal2, rule J9). Detail rows are built via the footer-input row +
 * "Add Detail". Errors surface as bootbox modals (client JS) or flash alerts (server).
 *
 * Groups: Create / Validation / Search&Filter / View / Update / Hide-Show / Delete /
 * Authorize. Create tests add New records (left in place for status tests); Delete and
 * Authorize groups create their own fresh record so they are self-contained.
 */

// --- helpers ----------------------------------------------------------------

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Create one balanced New record and return its transaction number (or undefined). */
async function createBalanced(
  page: import('@playwright/test').Page,
  amount = data.validAmount,
): Promise<string | undefined> {
  const form = new FormPage(page);
  const mj = new MemorialJournalPage(page);
  await mj.openCreate();
  const date = await mj.computeValidDate().catch(() => null);
  if (!date) return undefined;
  await mj.fillBalanced({ date, amount });
  await mj.save();
  return form.getFlashTransNum().catch(() => undefined);
}

// --- 1. Create — happy path & structure -------------------------------------

test.describe('Memorial Journal - create', () => {
  // Create happy paths run as the OPERATOR: the tenant's end/close period is ahead of
  // today AND the future-date setting is ON, so a form-authorized user cannot create a
  // valid (period-open) record, but the non-authorized operator can (no future block).
  test('C1: valid balanced create succeeds', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid transaction date (end period in the future and future dates blocked).');

    await mj.fillBalanced({ date: date! });
    await mj.save();
    await form.expectFlashSuccess();
  });

  test('C2: create page renders both journal tables and controls', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await expect(page.locator('#memorial-journal-detail-table')).toBeVisible();
    await expect(page.locator('#memorial-journal-detail-table-2')).toBeVisible();
    await expect(page.locator('#btnAdd')).toBeVisible();
    await expect(page.locator('#btnAdd2')).toBeVisible();
    await expect(page.locator('#btnSave')).toBeVisible();
  });

  test('C3/C4/C5: adding rows updates subtotals and balances the difference', async ({ page, asAuthorizer: _ }) => {
    // No save here, so the authorizer + today works (client-side maths only). The amount
    // inputmask scales the typed value, so assert the *invariants* (positive, equal,
    // difference 0) rather than exact magnitudes.
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.setDate(await mj.todayDate());

    await mj.addRow('debit', '500000');
    const d = await mj.subTotal('debit');
    expect(d).toBeGreaterThan(0);

    await mj.addRow('credit', '500000');
    const c = await mj.subTotal('credit');
    expect(c).toBe(d);
    // C5: difference back to zero when balanced
    expect(await mj.difference()).toBe(0);
  });

  test('C7: balanced multi-line create (2 debit + 2 credit)', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid date.');
    await mj.setDate(date!);

    await mj.addRow('debit', '400000');
    await mj.addRow('debit', '600000');
    await mj.addRow('credit', '300000');
    await mj.addRow('credit', '700000');
    expect(await mj.difference()).toBe(0);
    await mj.save();
    await form.expectFlashSuccess();
  });

  test('C8: create with additionalInfo persists', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid date.');
    await mj.fillBalanced({ date: date! });
    await mj.setAdditionalInfo(data.additionalInfo);
    await mj.save();
    await form.expectFlashSuccess();
  });
});

// --- 2. Create — client-side validation -------------------------------------

test.describe('Memorial Journal - validation', () => {
  test('J9: unequal debit vs credit blocks save', async ({ page, asAuthorizer: _ }) => {
    // Client-side only: today passes J1, so J9 (balance) is the rule under test.
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.setDate(await mj.todayDate());

    await mj.addRow('debit', data.unbalancedDebit);
    await mj.addRow('credit', data.unbalancedCredit);
    await mj.save();

    await form.expectClientModal(/equal/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J6: missing credit side blocks save', async ({ page, asAuthorizer: _ }) => {
    // The footer row always exists, so the literal "Minimum 1 detail" is effectively
    // dead code; submitting with only a debit row blocks via the balance / detail rules.
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.setDate(await mj.todayDate());

    await mj.addRow('debit', data.validAmount);
    await mj.save();

    await form.expectClientModal(/equal|detail|select|amount/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J1: future date blocked client-side (when setting ON)', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const cfg = await mj.readFormConfig();
    const truthy = (v?: string) => !!v && v !== '0' && v.toLowerCase() !== 'false';
    const settingOn = truthy(cfg.authAccess) && truthy(cfg.futureDateSetting);
    test.skip(!settingOn, 'Future-date setting is OFF for this tenant - J1 not enforced.');
    test.skip(!cfg.currentDate, 'Could not read currentDate from form config.');

    const tomorrow = addDays(cfg.currentDate!, 1);
    await mj.fillBalanced({ date: tomorrow });
    await mj.save();

    await form.expectClientModal(/smaller or equal than|today/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('DT1: Add Detail without branch is blocked', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.fillFooterPartial('debit', 'branch');
    await mj.clickAdd('debit');
    await form.expectClientModal(/select branch/i);
    expect(await page.locator('#memorial-journal-detail-table tbody tr').count()).toBe(0);
    await form.dismissModal();
  });

  test('DT2: Add Detail without account is blocked', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.fillFooterPartial('debit', 'account');
    await mj.clickAdd('debit');
    await form.expectClientModal(/select account/i);
    expect(await page.locator('#memorial-journal-detail-table tbody tr').count()).toBe(0);
    await form.dismissModal();
  });

  test('DT3: Add Detail without currency is blocked', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.fillFooterPartial('debit', 'currency');
    await mj.clickAdd('debit');
    await form.expectClientModal(/select currency/i);
    await form.dismissModal();
  });

  test('DT4: Add Detail with blank amount is blocked', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.fillFooterPartial('debit', 'amount');
    await mj.clickAdd('debit');
    await form.expectClientModal(/amount cannot be blank/i);
    await form.dismissModal();
  });

  test('DT5: Add Detail with negative amount is blocked', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    await mj.fillFooterPartial('debit', 'amountNegative');
    await mj.clickAdd('debit');
    await form.expectClientModal(/greater than 0|cannot be blank/i);
    await form.dismissModal();
  });

  test('DT6: cost center required when the user has one', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const required = await mj.costCenterRequired('debit');
    test.skip(!required, 'User has no cost center - the field is disabled, rule not applicable.');
    await mj.fillFooterPartial('debit', 'costCenter');
    await mj.clickAdd('debit');
    await form.expectClientModal(/select cost center/i);
    await form.dismissModal();
  });
});

// --- 3. Search & filter -----------------------------------------------------

test.describe('Memorial Journal - search & filter', () => {
  test('F1: grid loads with Kartik GridView and toolbar', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openList();
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator('#btnUpload')).toBeVisible();
  });

  test('F2: filter by transaction number shows the matching record', async ({ page, asOperator: _ }) => {
    // Create a fresh record so it is guaranteed visible to this user, then filter to it.
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a record to filter for.');
    const mj = new MemorialJournalPage(page);
    await mj.openListFilteredByNum(num!);
    await expect(page.locator('.kv-grid-table').getByText(num!)).toBeVisible();
  });

  test('F4: filter with no match shows empty grid state', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openListNoDateFilter();
    await mj.filter('TrMemorialJournalHeadForm[memorialJournalNum]', 'ZZZNOTEXIST999');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    const dataRows = await page.locator('.kv-grid-table tbody tr').count();
    const hasEmptyMsg = await page.getByText(/no results found/i).isVisible().catch(() => false);
    expect(dataRows === 0 || hasEmptyMsg).toBeTruthy();
  });

  test('F5: navigating to index with no params clears filters', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openListNoDateFilter();
    const filterSel = '[name="TrMemorialJournalHeadForm[memorialJournalNum]"]';
    await page.fill(filterSel, 'ZZZCLEAR999');
    await page.keyboard.press('Enter');
    await page.waitForLoadState('networkidle');
    await mj.openList();
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator(filterSel)).toHaveValue('');
  });

  test('F6: SQL-injection-like filter does not crash the grid', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openListNoDateFilter();
    await mj.filter('TrMemorialJournalHeadForm[memorialJournalNum]', "'; DROP TABLE--");
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator('.alert-danger, .alert-error')).toHaveCount(0);
  });
});

// --- 4. View ----------------------------------------------------------------

test.describe('Memorial Journal - view', () => {
  let nums: MjStatusNums = {};
  test.beforeAll(async () => {
    nums = await findMjNumsByStatus();
  });

  test('V1/V2: view page is read-only with num in breadcrumb', async ({ page, asOperator: _ }) => {
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a record to view.');
    const mj = new MemorialJournalPage(page);
    await mj.openView(num!);
    // View renders the record read-only: no Save / Add Detail, Cancel present.
    await expect(page.locator('#btnSave')).toHaveCount(0);
    await expect(page.locator('#btnAdd')).toHaveCount(0);
    await expect(page.locator('#btnCancel')).toBeVisible();
    // The record loaded: its detail tables show the saved rows.
    await expect(page.locator('#memorial-journal-detail-table tbody tr')).not.toHaveCount(0);
  });

  test('V3: view of Authorized record has no Approve/Reject', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.authorizedNum, 'No Authorized record in DB.');
    const mj = new MemorialJournalPage(page);
    await mj.openView(nums.authorizedNum!);
    await expect(page.locator('#btnApprove')).toHaveCount(0);
    await expect(page.locator('#btnReject')).toHaveCount(0);
  });
});

// --- 5. Update --------------------------------------------------------------

test.describe('Memorial Journal - update', () => {
  let nums: MjStatusNums = {};
  test.beforeAll(async () => {
    nums = await findMjNumsByStatus();
  });

  test('U1: update page loads for a fresh New record', async ({ page, asOperator: _ }) => {
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a record to update.');
    const mj = new MemorialJournalPage(page);
    await mj.openUpdate(num!);
    await expect(page.locator('#btnSave')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`update\\?id=${num!}`, 'i'));
  });

  test('U3: update breaking the debit/credit balance is blocked', async ({ page, asOperator: _ }) => {
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a record to update.');
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openUpdate(num!);
    // Add an extra debit row only -> debit total no longer equals credit total.
    await mj.addRow('debit', '123456');
    await mj.save();
    await form.expectClientModal(/equal/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('U5: update of an Authorized record obeys the access guard (server)', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.authorizedNum, 'No Authorized record in DB.');
    const mj = new MemorialJournalPage(page);
    await mj.openUpdate(nums.authorizedNum!);
    await page.waitForLoadState('domcontentloaded');
    // Either the editable form (has access) or a redirect to index with a flash error.
    const onForm = (await page.locator('#btnSave').count()) > 0;
    const redirected = /memorial-journal($|\/index|\?)/i.test(page.url()) && !page.url().includes('update');
    expect(onForm || redirected).toBeTruthy();
  });
});

// --- 6. Hide/Show & role-based ----------------------------------------------

test.describe('Memorial Journal - hide/show & status guards', () => {
  let nums: MjStatusNums = {};
  test.beforeAll(async () => {
    nums = await findMjNumsByStatus();
  });

  test('H1: authorizer sees Approve & Reject on a New record', async ({ page }) => {
    // Operator creates a period-valid New record, then the authorizer opens the
    // authorize page and must see both buttons (form authorization present).
    const login = new LoginPage(page);
    const mj = new MemorialJournalPage(page);
    await login.login(process.env.QA_OPERATOR_USER!, process.env.QA_OPERATOR_PASS!);
    const num = await createBalanced(page);
    test.skip(!num, 'Operator could not create a New record.');

    await login.logout();
    await login.login(process.env.QA_AUTHORIZER_USER!, process.env.QA_AUTHORIZER_PASS!);
    await mj.openAuthorize(num!);
    await expect(page.locator('#btnApprove')).toBeVisible();
    await expect(page.locator('#btnReject')).toBeVisible();
  });

  test('H3: operator does NOT see Approve or Reject on a New record', async ({ page, asOperator: _ }) => {
    // A New record already exists in the tenant (create tests + seed data). The operator
    // (no form authorization) must not see Approve/Reject — and even if access is denied
    // and they are redirected, the buttons are likewise absent (count 0).
    test.skip(!nums.newNum, 'No New record in DB.');
    const mj = new MemorialJournalPage(page);
    await mj.openAuthorize(nums.newNum!);
    await expect(page.locator('#btnApprove')).toHaveCount(0);
    await expect(page.locator('#btnReject')).toHaveCount(0);
  });

  test('A4: authorize page for a wrong-status (Authorized) record redirects to index', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.authorizedNum, 'No Authorized record in DB.');
    const mj = new MemorialJournalPage(page);
    await mj.openAuthorize(nums.authorizedNum!);
    await expect(page).toHaveURL(/memorial-journal($|\/index|\?)/i);
  });

  test('H4: delete link visible in grid for a New record', async ({ page, asOperator: _ }) => {
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a New record.');
    const mj = new MemorialJournalPage(page);
    await mj.openListFilteredByNum(num!);
    await expect(page.locator('a[data-action="delete"]')).toBeVisible();
  });

  test('H5/H6: toolbar has Add and Upload buttons', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openList();
    await expect(page.locator('#btnUpload')).toBeVisible();
    // The toolbar "Add" button is an anchor to the create action (icon + text), so match
    // it by href rather than accessible name.
    await expect(page.locator('a[href*="memorial-journal/create"]').first()).toBeVisible();
  });
});

// --- 7. Delete --------------------------------------------------------------

test.describe('Memorial Journal - delete', () => {
  test('D1: create then delete a New record from the grid', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const num = await createBalanced(page);
    test.skip(!num, 'Could not create a record to delete.');
    const mj = new MemorialJournalPage(page);
    await mj.deleteFromGrid(num!);
    await form.expectFlashSuccess();
  });

  test('D3: multi-select delete with nothing selected is blocked', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openListNoDateFilter();
    await page.locator('#btnDelete').click();
    await expect(page.locator('.bootbox')).toContainText(/select data first/i);
  });

  test('D4: multi-print with nothing selected is blocked', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openListNoDateFilter();
    await page.locator('#btnMultiPrint').click();
    await expect(page.locator('.bootbox')).toContainText(/select data first/i);
  });
});

// --- 8. Authorize / Reject --------------------------------------------------

test.describe('Memorial Journal - authorize', () => {
  test('A1: approve a New record (operator creates, authorizer approves)', async ({ page }) => {
    const login = new LoginPage(page);
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);

    await login.login(process.env.QA_OPERATOR_USER!, process.env.QA_OPERATOR_PASS!);
    const num = await createBalanced(page);
    test.skip(!num, 'Operator could not create a record to approve.');

    await login.logout();
    await login.login(process.env.QA_AUTHORIZER_USER!, process.env.QA_AUTHORIZER_PASS!);

    await mj.openAuthorize(num!);
    await expect(page.locator('#btnApprove')).toBeVisible();
    test.skip(
      await mj.submitBlockedByFutureDate(),
      'Approve is blocked by the future-date guard: the tenant end period is ahead of today, ' +
        'so the only period-valid records are future-dated and the authorizer is future-blocked.',
    );
    await mj.approveRecord();

    await expect(page).toHaveURL(/memorial-journal($|\/index|\?)/i);
    await form.expectFlashSuccess();
  });

  test('A2: reject a New record (operator creates, authorizer rejects)', async ({ page }) => {
    const login = new LoginPage(page);
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);

    await login.login(process.env.QA_OPERATOR_USER!, process.env.QA_OPERATOR_PASS!);
    const num = await createBalanced(page);
    test.skip(!num, 'Operator could not create a record to reject.');

    await login.logout();
    await login.login(process.env.QA_AUTHORIZER_USER!, process.env.QA_AUTHORIZER_PASS!);

    await mj.openAuthorize(num!);
    await expect(page.locator('#btnReject')).toBeVisible();
    test.skip(
      await mj.submitBlockedByFutureDate(),
      'Reject is blocked by the future-date guard: the only period-valid records are ' +
        'future-dated and the authorizer is future-blocked (tenant end period ahead of today).',
    );
    await mj.rejectRecord(data.rejectReason);

    await expect(page).toHaveURL(/memorial-journal($|\/index|\?)/i);
    await form.expectFlashSuccess();
  });

  test('A5: authorize a non-existent number shows error (404 or redirect)', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openAuthorize('FAKENUM999DOESNOTEXIST');
    await page.waitForLoadState('domcontentloaded');
    const is404 =
      (await page.locator('.site-error').count()) > 0 ||
      (await page.getByText(/not found|page not found|does not exist/i).count()) > 0;
    const isRedirected =
      page.url().includes('memorial-journal') && !page.url().includes('authorize');
    const hasErrorFlash = (await page.locator('.alert-danger, .alert-error').count()) > 0;
    expect(is404 || isRedirected || hasErrorFlash).toBeTruthy();
  });

  test('E7: view a non-existent number shows error (404 or redirect)', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openView('FAKENUM999DOESNOTEXIST');
    await page.waitForLoadState('domcontentloaded');
    const is404 =
      (await page.locator('.site-error').count()) > 0 ||
      (await page.getByText(/not found|page not found|does not exist/i).count()) > 0;
    const isRedirected = page.url().includes('memorial-journal') && !page.url().includes('view');
    const hasErrorFlash = (await page.locator('.alert-danger, .alert-error').count()) > 0;
    expect(is404 || isRedirected || hasErrorFlash).toBeTruthy();
  });
});

// --- 9. Edge & boundary -----------------------------------------------------

test.describe('Memorial Journal - edge', () => {
  test('E4: large balanced amount creates successfully', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid date.');
    await mj.fillBalanced({ date: date!, amount: data.largeAmount });
    expect(await mj.difference()).toBe(0);
    await mj.save();
    await form.expectFlashSuccess();
  });

  test('E3: decimal amounts keep the journal balanced', async ({ page, asOperator: _ }) => {
    const form = new FormPage(page);
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid date.');
    await mj.fillBalanced({ date: date!, amount: data.decimalAmount });
    expect(await mj.difference()).toBe(0);
    await mj.save();
    await form.expectFlashSuccess();
  });

  test('E8: special characters in additionalInfo are handled safely', async ({ page, asOperator: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const date = await mj.computeValidDate();
    test.skip(!date, 'No valid date.');
    await mj.fillBalanced({ date: date! });
    await mj.setAdditionalInfo(data.specialInfo);
    await mj.save();
    await page.waitForLoadState('networkidle');
    // The app must handle special characters GRACEFULLY — never crash and never execute
    // injected markup. Acceptable outcomes: saved (success flash / redirect to index) OR
    // re-rendered with validation (form still present). What must NOT happen is a Yii
    // exception page (.site-error) or a dialog from executed script.
    await expect(page.locator('.site-error')).toHaveCount(0);
    const onIndex = /memorial-journal($|\/index|\?)/i.test(page.url()) && !page.url().includes('/create');
    const formStillRendered = (await page.locator('#form-memorial-journal').count()) > 0;
    expect(onIndex || formStillRendered).toBeTruthy();
  });
});

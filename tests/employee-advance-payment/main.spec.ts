import { type Page } from '@playwright/test';
import { test, expect } from '../../src/fixtures/auth';
import { EmployeeAdvancePage } from '../../src/pages/menu/EmployeeAdvancePage';
import { FormPage } from '../../src/pages/FormPage';
import { findEapNumsByStatus, type EapStatusNums } from '../../src/fixtures/db';
import data from '../../src/fixtures/data/employee-advance-payment.json';

/**
 * Employee Advance Payment - comprehensive UI end-to-end tests.
 *
 * Test groups (in dependency-safe order):
 *   1. Create         - happy path + client-side validations (J1..J6)
 *   2. Search/Filter  - index grid filter inputs and empty-state
 *   3. View           - readonly detail page
 *   4. Update         - edit page access
 *   5. Hide/Show      - role-based button visibility + status guards (read-only DB)
 *   6. Delete         - create then delete from grid
 *   7. Authorize      - approve and reject flows (each creates its own fresh record)
 *
 * Groups 1-5 leave the DB state read-only after running (create tests add New records;
 * those stay as-is for the hide/show group). Groups 6-7 mutate data deliberately but
 * each creates its own record first so they are fully self-contained.
 */

// --- helpers ----------------------------------------------------------------

/** Add `days` to a YYYY-MM-DD string, timezone-safe (uses noon to avoid DST). */
function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// --- 1. Create --------------------------------------------------------------

test.describe('Employee Advance Payment - create', () => {
  test('happy path: valid create succeeds', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(
      !date,
      'No valid transaction date (end period is in the future and future dates are blocked).',
    );

    await eap.fillValidAuto({ date: date! });
    await eap.save();
    await form.expectFlashSuccess();
  });

  test('J1: future date is blocked client-side (when setting is ON)', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    const cfg = await eap.readFormConfig();

    const truthy = (v?: string) =>
      !!v && v !== '0' && v.toLowerCase() !== 'false';
    const settingOn = truthy(cfg.authAccess) && truthy(cfg.futureDateSetting);

    test.skip(!settingOn, 'Future-date setting is OFF for this tenant - J1 is not enforced.');
    test.skip(!cfg.currentDate, 'Could not read currentDate from form config.');

    const tomorrow = addDays(cfg.currentDate!, 1);
    await eap.fillValidAuto({ date: tomorrow });
    await eap.save();

    await form.expectClientModal(/smaller or equal than|today|future/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J2: date before end period is blocked client-side', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    await eap.fillValidAuto({ date: data.dateBeforeEndPeriod });
    await eap.save();

    await form.expectClientModal(/period/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J3: rate equal to zero is blocked client-side', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    // Compute a valid date so J2 (end-period) does NOT also fire and create a double popup.
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(
      !date,
      'No valid date for this tenant — cannot isolate J3 without J2 also triggering.',
    );

    await eap.fillValidAuto({ date: date! });
    // Wait for currency-change AJAX (auto-fills rate) to complete
    await page.waitForLoadState('networkidle');
    // Force rate to 0 - bypasses readonly that IDR currency normally enforces
    await eap.forceRateZero();
    await eap.save();

    await form.expectClientModal(/rate.*greater than 0|rate must be/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J6: zero total is blocked client-side', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    // Compute a valid date so J2 does NOT also fire and create a double popup.
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(
      !date,
      'No valid date for this tenant — cannot isolate J6 without J2 also triggering.',
    );

    await eap.fillValidAuto({ date: date!, total: data.zeroTotal });
    await eap.save();

    await form.expectClientModal(/total|amount|0/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J4: OY CoA with decimal total is blocked client-side', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    const cfg = await eap.readFormConfig();
    test.skip(!cfg.coaNoOy, 'OY CoA (coaNoOy) not configured for this tenant - J4 cannot be triggered.');

    const oyOptionExists = await page.locator(`#coaNoInput option[value="${cfg.coaNoOy}"]`).count() > 0;
    test.skip(!oyOptionExists, 'OY CoA value not found in the dropdown - J4 cannot be triggered.');

    // Compute a valid date so J2 does NOT also fire and create a double popup.
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(!date, 'No valid date for this tenant — cannot isolate J4 without J2 also triggering.');

    await eap.fillValidAuto({ date: date!, coaNo: cfg.coaNoOy, total: data.oy.decimalTotal });
    await eap.save();

    await form.expectClientModal(/decimal|OY Payment/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('J5: OY CoA with total below minimum is blocked client-side', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    const cfg = await eap.readFormConfig();
    test.skip(!cfg.coaNoOy, 'OY CoA (coaNoOy) not configured for this tenant - J5 cannot be triggered.');
    test.skip(!cfg.minLimitOy || Number(cfg.minLimitOy) <= 0, 'minLimitOy is zero or not set - J5 cannot be triggered.');

    const oyOptionExists = await page.locator(`#coaNoInput option[value="${cfg.coaNoOy}"]`).count() > 0;
    test.skip(!oyOptionExists, 'OY CoA value not found in the dropdown - J5 cannot be triggered.');

    // Compute a valid date so J2 does NOT also fire and create a double popup.
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(!date, 'No valid date for this tenant — cannot isolate J5 without J2 also triggering.');

    // Use an integer total that is below the minimum limit
    const belowMin = String(Math.max(0, Number(cfg.minLimitOy) - 1));
    await eap.fillValidAuto({ date: date!, coaNo: cfg.coaNoOy, total: belowMin });
    await eap.save();

    await form.expectClientModal(/min amount|minimum/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });

  test('C2: missing employee is not accepted by the server', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);

    await eap.openCreate();
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(!date, 'No valid date for this tenant.');

    // Fill all fields except employee code (hidden input stays empty)
    await eap.fillWithoutEmployee({ date: date! });
    await eap.save();

    // Server rejects missing employee — success flash must NOT appear
    await expect(page.locator('.alert-success')).toHaveCount(0);
  });
});

// --- 2. Search & Filter -----------------------------------------------------

test.describe('Employee Advance Payment - search & filter', () => {
  let nums: EapStatusNums = {};
  test.beforeAll(async () => {
    nums = await findEapNumsByStatus();
  });

  test('grid loads and shows the Kartik GridView table', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();
    await expect(page.locator('.kv-grid-table')).toBeVisible();
  });

  test('filter by transaction number shows only the matching record', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB - cannot filter by known number.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', nums.newNum!);
    await page.waitForLoadState('networkidle');

    await expect(page.locator('.kv-grid-table').getByText(nums.newNum!)).toBeVisible();
    await expect(page.locator('.kv-grid-table tbody tr')).toHaveCount(1);
  });

  test('filter with no match shows empty grid state', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', 'ZZZNOTEXIST999');
    await page.waitForLoadState('networkidle');

    await expect(page.locator('.kv-grid-table')).toBeVisible();
    const dataRows = await page.locator('.kv-grid-table tbody tr').count();
    const hasEmptyMsg = await page.getByText(/no results found/i).isVisible();
    expect(dataRows === 0 || hasEmptyMsg).toBeTruthy();
  });

  test('filter by employee dropdown shows filtered results without error', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    const filterSel = '[name="TrEmployeeAdvanceForm[employeeCode]"]';
    const optionCount = await page.locator(`${filterSel} option`).count();
    test.skip(optionCount <= 1, 'No employee options in filter dropdown - empty DB.');

    // Index 0 is the "- All -" prompt; index 1 is the first real employee.
    await page.selectOption(filterSel, { index: 1 });
    await page.waitForLoadState('networkidle');

    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator('.alert-danger, .alert-error')).toHaveCount(0);
  });

  test('navigating to index with no params clears all filters', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    // Apply a filter so the input has a value
    const filterSel = '[name="TrEmployeeAdvanceForm[employeeAdvanceNum]"]';
    await page.fill(filterSel, 'ZZZCLEAR999');
    await page.keyboard.press('Enter');
    await page.waitForLoadState('networkidle');

    // Navigate to index fresh (no query params) - Yii2 clears session filter
    await eap.openList();
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator(filterSel)).toHaveValue('');
  });

  test('F6: filter with special characters does not crash the grid', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    // SQL-injection-like string; the server must escape it safely
    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', "'; DROP TABLE--");
    await page.waitForLoadState('networkidle');

    // Grid must still render — no server error, no crash
    await expect(page.locator('.kv-grid-table')).toBeVisible();
    await expect(page.locator('.alert-danger, .alert-error')).toHaveCount(0);
  });
});

// --- 3. View ----------------------------------------------------------------

test.describe('Employee Advance Payment - view', () => {
  let nums: EapStatusNums = {};
  test.beforeAll(async () => {
    nums = await findEapNumsByStatus();
  });

  test('view page loads with transaction number in breadcrumb', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openView(nums.newNum!);
    await expect(page.locator('.breadcrumb')).toContainText(nums.newNum!);
  });

  test('view page is readonly: no Save button, has Cancel button', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openView(nums.newNum!);
    await expect(page.locator('#btnSave')).toHaveCount(0);
    await expect(page.locator('#btnCancel')).toBeVisible();
  });

  test('view of Released record has no Approve or Reject buttons', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.releasedNum, 'No Released-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openView(nums.releasedNum!);
    await expect(page.locator(eap.sel.btnApprove)).toHaveCount(0);
    await expect(page.locator(eap.sel.btnReject)).toHaveCount(0);
  });
});

// --- 4. Update --------------------------------------------------------------

test.describe('Employee Advance Payment - update', () => {
  let nums: EapStatusNums = {};
  test.beforeAll(async () => {
    nums = await findEapNumsByStatus();
  });

  test('update page loads for a New-status record', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openUpdate(nums.newNum!);
    await expect(page.locator('#btnSave')).toBeVisible();
    await expect(page.locator('.breadcrumb')).toContainText(nums.newNum!);
  });

  test('update of a Released record is blocked: redirects to index with error', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.releasedNum, 'No Released-status record in DB.');
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);
    await eap.openUpdate(nums.releasedNum!);
    // Controller redirects to index and sets flash error for Released records
    await expect(page).toHaveURL(/employee-advance-payment($|\/index|\?)/i);
    await form.expectFlashError();
  });

  test('U3: J2 date validation applies on the update form too', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB to test update validation.');
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    await eap.openUpdate(nums.newNum!);
    // Override only the date to a value before end period — all other fields stay as-is
    await eap.setDate(data.dateBeforeEndPeriod);
    await eap.save();

    await form.expectClientModal(/period/i);
    await form.expectNotSubmitted();
    await form.dismissModal();
  });
});

// --- 5. Hide/Show & Status guards -------------------------------------------

test.describe('Employee Advance Payment - hide/show & status guards', () => {
  let nums: EapStatusNums = {};
  test.beforeAll(async () => {
    nums = await findEapNumsByStatus();
  });

  test('authorizer sees Approve & Reject on a New record', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openAuthorize(nums.newNum!);
    await expect(page.locator(eap.sel.btnApprove)).toBeVisible();
    await expect(page.locator(eap.sel.btnReject)).toBeVisible();
  });

  test('operator does NOT see Approve or Reject on a New record', async ({ page, asOperator: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openAuthorize(nums.newNum!);
    await expect(page.locator(eap.sel.btnApprove)).toHaveCount(0);
    await expect(page.locator(eap.sel.btnReject)).toHaveCount(0);
  });

  test('authorize page for Released record redirects to index', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.releasedNum, 'No Released-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openAuthorize(nums.releasedNum!);
    // Controller: statusID > 1 -> redirect(['index'])
    await expect(page).toHaveURL(/employee-advance-payment($|\/index|\?)/i);
  });

  test('delete link is visible in grid for a New record (authorizer)', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.newNum, 'No New-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();
    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', nums.newNum!);
    await page.waitForLoadState('networkidle');
    await expect(page.locator('a[data-action="delete"]')).toBeVisible();
  });

  test('delete link for Released record carries a non-New status (JS will block it)', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.releasedNum, 'No Released-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();
    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', nums.releasedNum!);
    await page.waitForLoadState('networkidle');

    const deleteLink = page.locator('a[data-action="delete"]');
    if (await deleteLink.count() > 0) {
      const statusVal = await deleteLink.first().getAttribute('data-status');
      // Released statusID = 27; JS blocks delete for status not in [1, 2, 3]
      expect(Number(statusVal)).not.toBe(1);
    }
  });
});

// --- 6. Delete --------------------------------------------------------------

test.describe('Employee Advance Payment - delete', () => {
  let nums: EapStatusNums = {};
  test.beforeAll(async () => {
    nums = await findEapNumsByStatus();
  });

  test('D2: delete blocked for Released record - JS shows blocking alert', async ({ page, asAuthorizer: _ }) => {
    test.skip(!nums.releasedNum, 'No Released-status record in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await eap.filter('TrEmployeeAdvanceForm[employeeAdvanceNum]', nums.releasedNum!);
    await page.waitForLoadState('networkidle');

    // Click the delete link - initGridButton() intercepts before any HTTP request fires
    await page.locator('a[data-action="delete"]').first().click();

    // regularAlert() → bootbox.alert() with "Only New and Rejected transaction that can be deleted"
    const alertModal = page.locator('.bootbox');
    await expect(alertModal).toBeVisible({ timeout: 5_000 });
    await expect(alertModal).toContainText(/new|rejected|cannot delete/i);

    // Dismiss the alert
    await alertModal.getByRole('button', { name: /ok/i }).click();

    // We must still be on the list page - no navigation happened
    await expect(page).toHaveURL(/employee-advance-payment($|\/index|\?)/i);
  });

  test('D1: create a record then delete it from the grid', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    // Step 1: Create a fresh New record
    await eap.openCreate();
    const date = await eap.computeValidDate().catch(() => null);
    test.skip(!date, 'Cannot create a record to delete: no valid date for this tenant.');

    await eap.fillValidAuto({ date: date! });
    await eap.save();
    await form.expectFlashSuccess();

    // Step 2: Extract transaction number from the success flash message
    const newNum = await form.getFlashTransNum();
    expect(newNum).toBeTruthy();

    // Step 3: Delete from the grid (filter -> delete link -> bootbox Yes -> redirect)
    await eap.deleteFromGrid(newNum!);

    // Step 4: Success flash must appear after redirect to index
    await form.expectFlashSuccess();
  });
});

// --- 7. Authorize -----------------------------------------------------------

test.describe('Employee Advance Payment - authorize', () => {
  /** Create a fresh New record and return its transaction number. Returns null if no valid date. */
  async function createFreshRecord(page: Page): Promise<string | null> {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);
    await eap.openCreate();
    const date = await eap.computeValidDate().catch(() => null);
    if (!date) return null;
    await eap.fillValidAuto({ date });
    await eap.save();
    return (await form.getFlashTransNum()) ?? null;
  }

  test('approve a New record: success flash shown, redirected to index', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    const num = await createFreshRecord(page);
    test.skip(!num, 'Could not create a record to approve (no valid date for this tenant).');

    await eap.openAuthorize(num!);
    await expect(page.locator(eap.sel.btnApprove)).toBeVisible();
    await eap.approveRecord();

    await expect(page).toHaveURL(/employee-advance-payment($|\/index|\?)/i);
    await form.expectFlashSuccess();
  });

  test('reject a New record: success flash shown, redirected to index', async ({ page, asAuthorizer: _ }) => {
    const form = new FormPage(page);
    const eap = new EmployeeAdvancePage(page);

    const num = await createFreshRecord(page);
    test.skip(!num, 'Could not create a record to reject (no valid date for this tenant).');

    await eap.openAuthorize(num!);
    await expect(page.locator(eap.sel.btnReject)).toBeVisible();
    await eap.rejectRecord();

    await expect(page).toHaveURL(/employee-advance-payment($|\/index|\?)/i);
    await form.expectFlashSuccess();
  });

  test('A3: view a non-existent transaction number shows an error (404 or redirect)', async ({ page, asAuthorizer: _ }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openView('FAKENUM999DOESNOTEXIST');

    // Controller calls findModel() which throws NotFoundHttpException (renders 404)
    // OR redirects back to the list. Either is acceptable — what must NOT happen is a success page.
    const is404 = await page.locator('h1, h2').filter({ hasText: /404|not found/i }).isVisible();
    const isRedirected =
      page.url().includes('employee-advance-payment') && !page.url().includes('view');
    const hasErrorFlash = await page.locator('.alert-danger, .alert-error').isVisible();

    expect(is404 || isRedirected || hasErrorFlash).toBeTruthy();
  });
});

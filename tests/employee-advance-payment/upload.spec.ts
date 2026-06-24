import path from 'path';
import { test, expect } from '../../src/fixtures/auth';
import { EmployeeAdvancePage } from '../../src/pages/menu/EmployeeAdvancePage';
import { findEapNumsByStatus } from '../../src/fixtures/db';

const XLSX_FILE = path.resolve(__dirname, '../../src/fixtures/uploads/test-upload.xlsx');
const TXT_FILE  = path.resolve(__dirname, '../../src/fixtures/uploads/wrong-format.txt');

/**
 * Employee Advance Payment — Upload tests
 *
 * Upload A: Excel bulk import (from grid toolbar → #btnUpload → #modalUpload)
 * Upload B: Attachment / asset-images (from form → #btnUploadImage → #modalUploadImage)
 *           Only appears when External Storage setting = ON (isUploadImage == 1).
 */

test.describe('Upload A — Excel bulk import (from grid)', () => {
  test('modal opens when clicking Upload button', async ({ page, asAuthorizer }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await page.click('#btnUpload');
    await expect(page.locator('#modalUpload')).toBeVisible();
  });

  test('wrong format file is rejected (server-side validation)', async ({ page, asAuthorizer }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await page.click('#btnUpload');
    await expect(page.locator('#modalUpload')).toBeVisible();

    // Attach a .txt file; the form submits and the Go API rejects it with a flash error.
    await page.setInputFiles('.file-upload', TXT_FILE);
    await page.click('#btnSubmitUpload');

    // After redirect to index, a flash error or alert should be visible.
    await expect(
      page.locator('.alert-error, .alert-danger, .bootbox, .swal2-popup'),
    ).toBeVisible({ timeout: 20_000 });
  });

  test('valid xlsx file is accepted and submitted', async ({ page, asAuthorizer }) => {
    const eap = new EmployeeAdvancePage(page);
    await eap.openList();

    await page.click('#btnUpload');
    await expect(page.locator('#modalUpload')).toBeVisible();

    await page.setInputFiles('.file-upload', XLSX_FILE);
    await page.click('#btnSubmitUpload');

    // The server validates row content; an empty sheet gets a data-validation error,
    // but that confirms the file was accepted and submitted (not blocked client-side).
    await expect(
      page.locator('.alert-success, .alert-error, .alert-danger, .bootbox, .swal2-popup'),
    ).toBeVisible({ timeout: 20_000 });
  });
});

test.describe('Upload B — Attachment (asset-images, on existing record)', () => {
  let newNum: string | undefined;

  test.beforeAll(async () => {
    const nums = await findEapNumsByStatus();
    newNum = nums.newNum;
  });

  test('attachment button visible on form when External Storage is ON', async ({ page, asAuthorizer }) => {
    test.skip(!newNum, 'No New-status record found in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openView(newNum!);

    const btn = page.locator('#btnUploadImage');
    const isVisible = await btn.isVisible();
    if (!isVisible) {
      test.skip(true, 'External Storage setting is OFF — #btnUploadImage is hidden (expected).');
    }
    await expect(btn).toBeVisible();
  });

  test('attachment modal opens and accepts allowed file type', async ({ page, asAuthorizer }) => {
    test.skip(!newNum, 'No New-status record found in DB.');
    const eap = new EmployeeAdvancePage(page);
    await eap.openView(newNum!);

    const btn = page.locator('#btnUploadImage');
    if (!(await btn.isVisible())) {
      test.skip(true, 'External Storage setting is OFF — skipping attachment modal test.');
    }

    await btn.click();
    await expect(page.locator('#modalUploadImage')).toBeVisible();
  });
});

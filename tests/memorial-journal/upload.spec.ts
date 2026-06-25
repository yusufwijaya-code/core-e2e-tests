import { test, expect } from '../../src/fixtures/auth';
import { MemorialJournalPage } from '../../src/pages/menu/MemorialJournalPage';
import * as path from 'path';

/**
 * Memorial Journal — upload flows.
 *
 * Two distinct upload paths exist:
 *   1. Index toolbar "Upload" -> #modalUpload (bulk Excel create via saveUpload()).
 *   2. Form-level "Upload" in _form.php (fills the detail tables from an Excel template).
 *
 * We exercise the modal open / required-file / wrong-format behaviour. A genuine valid
 * Excel import needs a template that matches the tenant's master data, so the positive
 * import case is left to manual verification (documented in COVERAGE.md).
 */

const UPLOADS = path.join(process.cwd(), 'src', 'fixtures', 'uploads');

test.describe('Memorial Journal - upload', () => {
  test('UL1: index Upload modal opens with a Download Template link', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openList();
    await page.locator('#btnUpload').click();
    await expect(page.locator('#modalUpload')).toBeVisible();
    await expect(page.locator('#modalUpload').getByText(/download template/i)).toBeVisible();
  });

  test('UL2: index Upload with no file selected is rejected', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openList();
    await page.locator('#btnUpload').click();
    await expect(page.locator('#modalUpload')).toBeVisible();
    // Submit without choosing a file -> inline has-error help-block (no AJAX upload).
    await page.locator('#btnSubmitUpload').click();
    await expect(
      page.locator('.field-trmemorialjournalheadform-fileupload .help-block'),
    ).toContainText(/select excel file/i);
  });

  test('UL4: form-level upload of a wrong-format file is rejected', async ({ page, asAuthorizer: _ }) => {
    const mj = new MemorialJournalPage(page);
    await mj.openCreate();
    const wrong = path.join(UPLOADS, 'wrong-format.txt');
    await page.locator('#fileUpload').setInputFiles(wrong);
    await page.locator('#btnUpload').click();
    // Server returns "File format not supported" via regularAlert (bootbox); no detail rows added.
    await expect(page.locator('.bootbox')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.bootbox')).toContainText(/format not supported|format/i);
    expect(await page.locator('#memorial-journal-detail-table tbody tr').count()).toBe(0);
  });
});

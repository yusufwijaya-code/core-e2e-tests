import { Page, expect } from '@playwright/test';

/**
 * Base helpers shared by all transaction form pages.
 *
 * In fnb-backend, validation feedback is NOT rendered inline (.help-block). Instead:
 *   - Client-side JS (beforeSubmit, rules J1..J7) shows a modal: bootbox (.bootbox)
 *     or SweetAlert2 (.swal2-popup).
 *   - Server-side / API results are shown as flash alerts (.alert-success / .alert-error).
 */
export class FormPage {
  constructor(protected readonly page: Page) {}

  /** Assert a success flash message is shown. */
  async expectFlashSuccess(): Promise<void> {
    await expect(this.page.locator('.alert-success')).toBeVisible();
  }

  /** Assert an error flash message is shown. */
  async expectFlashError(): Promise<void> {
    await expect(this.page.locator('.alert-error, .alert-danger')).toBeVisible();
  }

  /**
   * Assert a client-side validation modal with the given text appeared.
   * beforeSubmit can raise several bootbox alerts at once (one per failed rule),
   * so match the modal that contains the expected text rather than requiring a single one.
   */
  async expectClientModal(text: RegExp | string): Promise<void> {
    const modal = this.page.locator('.bootbox, .swal2-popup').filter({ hasText: text });
    await expect(modal.first()).toBeVisible();
  }

  /** Assert the form was NOT submitted (still on the create/update page, not the index). */
  async expectNotSubmitted(): Promise<void> {
    await expect(this.page).not.toHaveURL(/\/(index)?$/);
  }

  /**
   * Click Yes in an open bootbox confirm dialog.
   * yii.confirm() is overridden app-wide to use bootbox instead of window.confirm().
   * Used after clicking delete/approve/reject buttons that trigger data-confirm flows.
   */
  async confirmBootbox(): Promise<void> {
    const yesBtn = this.page.locator('.bootbox').getByRole('button', { name: /yes/i });
    await expect(yesBtn).toBeVisible({ timeout: 8_000 });
    await yesBtn.click();
  }

  /**
   * Dismiss ALL open bootbox/swal modals.
   * beforeSubmit can fire several smallAlert() calls simultaneously (one per failed
   * J-rule), so multiple bootbox modals may be stacked. This loops until none remain.
   */
  async dismissModal(): Promise<void> {
    for (let i = 0; i < 6; i++) {
      const okBtn = this.page
        .locator('.bootbox .btn-primary, .swal2-popup .swal2-confirm')
        .first();
      if (!(await okBtn.isVisible())) break;
      await okBtn.click();
      // wait for the modal close animation before checking for the next one
      await this.page.waitForTimeout(400);
    }
  }

  /**
   * Extract the transaction number from a success flash message.
   * Flash format: "Successfully save Employee Advance Payment #EA202606220006"
   * Returns undefined if no flash or no number found.
   */
  async getFlashTransNum(): Promise<string | undefined> {
    const flash = this.page.locator('.alert-success');
    await flash.waitFor({ state: 'visible', timeout: 15_000 });
    const text = await flash.textContent();
    return text?.match(/#([A-Z0-9]+)/)?.[1];
  }
}

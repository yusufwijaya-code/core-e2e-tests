import { Page } from '@playwright/test';
import { GridPage } from '../GridPage';

/**
 * Memorial Journal menu page object.
 *
 * Selectors verified from fnb-backend/views/memorial-journal/_form.php + index.php.
 * The Yii2 form-model is TrMemorialJournalHeadForm, so auto IDs are
 * #trmemorialjournalheadform-*. The detail rows use hand-written classes
 * (memorialJournalDetail*) with a {{Count}} suffix; the footer "input" row uses the
 * literal suffix `Input` (debit) / `2Input` (credit). Keep them all centralized here.
 *
 * Memorial Journal is DOUBLE-ENTRY: a Debit table (#memorial-journal-detail-table,
 * typeID 1) and a Credit table (#memorial-journal-detail-table-2, typeID 2). The form
 * only saves when subTotal1 === subTotal2 (rule J9). A detail row is built by filling
 * the table's footer-input row and clicking "Add Detail" (#btnAdd / #btnAdd2).
 */

export type Side = 'debit' | 'credit';

interface SideSel {
  table: string;
  btnAdd: string;
  branch: string;
  currency: string;
  amount: string;
  notes: string;
  costCenter: string;
  coaNo: string; // hidden input that holds the chosen account
  browse: string; // the "..." browse button in the footer
  subTotal: string;
}

export class MemorialJournalPage extends GridPage {
  constructor(page: Page) {
    // fnb-backend PHP route is `memorial-journal` (MemorialJournalController).
    // Note: the go-core-api endpoint is `accounting/memorial-journal` — different layer.
    super(page, 'memorial-journal');
  }

  readonly sel = {
    form: '#form-memorial-journal',
    date: '#trmemorialjournalheadform-memorialjournaldate',
    additionalInfo: '#trmemorialjournalheadform-additionalinfo',
    difference: '#trmemorialjournalheadform-differencejournalamount',
    subTotal1: '#subTotal1',
    subTotal2: '#subTotal2',
    btnSave: '#btnSave',
    btnApprove: '#btnApprove',
    btnReject: '#btnReject',
    btnRejectSubmit: '#btnRejectSubmit',
    reason: '#reason',
    btnUploadImage: '#btnUploadImage',
    // index page
    btnAddToolbar: 'a:has-text("Add Memorial Journal"), .btn-create',
    btnUploadToolbar: '#btnUpload',
    modalUpload: '#modalUpload',
  };

  /** Per-side detail selectors. Footer-input row classes carry the literal `Input` suffix. */
  private side(side: Side): SideSel {
    if (side === 'debit') {
      return {
        table: '#memorial-journal-detail-table',
        btnAdd: '#btnAdd',
        branch: 'select.memorialJournalDetailBranchIDInput',
        currency: 'select.memorialJournalDetailCurrencyIDInput',
        amount: 'input.memorialJournalDetailAmountInput',
        notes: 'input.memorialJournalDetailNotesInput',
        costCenter: 'select.memorialJournalDetailCostCenterIDInput',
        coaNo: 'input.memorialJournalDetailCoaNoInput',
        browse: 'a.ModalDialogButton',
        subTotal: '#subTotal1',
      };
    }
    // NOTE: the credit footer row uses the Count suffix `Input2` (not `Input`) —
    // addRow2(...,'foot') stamps {{Count}} = 'Input2'. Debit uses `Input`.
    return {
      table: '#memorial-journal-detail-table-2',
      btnAdd: '#btnAdd2',
      branch: 'select.memorialJournalDetailBranchID2Input2',
      currency: 'select.memorialJournalDetailCurrencyID2Input2',
      amount: 'input.memorialJournalDetailAmount2Input2',
      notes: 'input.memorialJournalDetailNotes2Input2',
      costCenter: 'select.memorialJournalDetailCostCenterID2Input2',
      coaNo: 'input.memorialJournalDetailCoaNo2Input2',
      browse: 'a.ModalDialogButton',
      subTotal: '#subTotal2',
    };
  }

  // --- date ------------------------------------------------------------------

  /**
   * Set the DateControl value. The widget keeps the submit value in a HIDDEN input
   * (#trmemorialjournalheadform-memorialjournaldate) which beforeSubmit reads as a
   * Y-m-d string. Set it directly and fire change.
   */
  async setDate(date: string): Promise<void> {
    await this.page.locator(this.sel.date).evaluate((el, v) => {
      const input = el as HTMLInputElement;
      input.value = v;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, date);
  }

  /** Read the validation config the form embeds in its inline <script>. */
  async readFormConfig(): Promise<{
    endPeriod?: string;
    currentDate?: string;
    authAccess?: string;
    futureDateSetting?: string;
  }> {
    const html = await this.page.content();
    const grab = (re: RegExp): string | undefined => {
      const m = re.exec(html);
      return m ? m[1].trim().replace(/['"]/g, '') : undefined;
    };
    return {
      endPeriod: grab(/var endPeriodDate = '([^']*)'/),
      currentDate: grab(/var currentDate = '([^']*)'/),
      authAccess: grab(/var authAccess = ([^;]+);/),
      futureDateSetting: grab(/var futureDateSetting = ([^;]+);/),
    };
  }

  /** Today's date (from the form's inline currentDate). Always passes the J1 future-date
   *  rule; use it for client-side validation tests that don't need a successful save. */
  async todayDate(): Promise<string> {
    const c = await this.readFormConfig();
    if (!c.currentDate) throw new Error('Could not read currentDate from form config.');
    return c.currentDate;
  }

  /**
   * Compute a transaction date that the form will FULLY accept (save succeeds AND the
   * record is later update/authorize-able). The controller treats dates before the end
   * period as a closed period, so a manageable record needs date >= endPeriod. When
   * future dates are blocked (authAccess && futureDateSetting) and the end period is in
   * the future, no such date exists for this user — returns null so the caller can skip.
   *
   * Practically: form-authorized users are future-blocked and cannot create a manageable
   * record while the end period is ahead of today; the non-authorized operator can.
   */
  async computeValidDate(): Promise<string | null> {
    const c = await this.readFormConfig();
    const today = c.currentDate ?? '';
    const end = c.endPeriod ?? '0000-00-00';
    const truthy = (v?: string) => !!v && v !== '0' && v.toLowerCase() !== 'false';
    const futureBlocked = truthy(c.authAccess) && truthy(c.futureDateSetting);
    if (!futureBlocked) return end >= today ? end : today; // operator: use >= end period
    if (today >= end) return today; // form-auth user, period already open
    return null; // form-auth user + end period in the future -> impossible
  }

  // --- detail rows -----------------------------------------------------------

  /** Select the first real (non-empty) option of a footer <select>; returns the value. */
  private async selectFirstOption(selector: string, prefer?: string): Promise<string> {
    const value = await this.page.locator(`${selector} > option`).evaluateAll((opts, p) => {
      const arr = opts as HTMLOptionElement[];
      if (p && arr.some((o) => o.value === p)) return p;
      const real = arr.find((o) => o.value && o.value.trim() !== '');
      return real ? real.value : '';
    }, prefer);
    if (!value) throw new Error(`No selectable option found in ${selector}`);
    await this.page.selectOption(selector, value);
    return value;
  }

  /**
   * Open the account browse modal from a side's footer and pick the first account row.
   * The browse button copies its data-target-coano to #ModalDialogBody; clicking a
   * .ModalDialogSelect row writes data-return-coano into that target input.
   */
  private async pickFirstAccount(side: Side): Promise<string> {
    const s = this.side(side);
    const footBrowse = `${s.table} tfoot ${s.browse}`;
    await this.page.locator(footBrowse).first().click();
    await this.page.locator('#ModalDialogContainer').waitFor({ state: 'visible', timeout: 10_000 });
    const row = this.page.locator('#ModalDialogBody tr:has(.ModalDialogSelect)').first();
    await row.waitFor({ state: 'visible', timeout: 10_000 });
    await row.click();
    // Row click sets the hidden coaNo input and hides the modal.
    const coaSel = `${s.table} tfoot ${s.coaNo}`;
    await this.page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel) as HTMLInputElement | null;
        return !!el && el.value.trim() !== '';
      },
      coaSel,
      { timeout: 10_000 },
    );
    return this.page.locator(coaSel).inputValue();
  }

  /**
   * Build one valid detail row on the given side and commit it via "Add Detail".
   * All field values are read from the rendered page (active/accessible master data),
   * never hardcoded. Pass `amount` (a positive number string). Cost center is selected
   * only when its footer dropdown is enabled (user has a cost center).
   */
  async addRow(side: Side, amount: string): Promise<void> {
    const s = this.side(side);
    const foot = `${s.table} tfoot`;
    await this.selectFirstOption(`${foot} ${s.branch}`);
    await this.pickFirstAccount(side);

    // Cost center is mandatory only when the dropdown is enabled.
    const ccSel = `${foot} ${s.costCenter}`;
    const ccEnabled =
      (await this.page.locator(ccSel).count()) > 0 &&
      !(await this.page.locator(ccSel).isDisabled());
    if (ccEnabled) {
      const hasReal =
        (await this.page.locator(`${ccSel} > option`).evaluateAll((o) =>
          (o as HTMLOptionElement[]).some((x) => x.value && x.value.trim() !== ''),
        )) === true;
      if (hasReal) await this.selectFirstOption(ccSel);
    }

    await this.selectFirstOption(`${foot} ${s.currency}`, '1'); // prefer IDR -> rate 1
    await this.page.waitForLoadState('networkidle'); // currency change fires getRate AJAX
    const amtLoc = this.page.locator(`${foot} ${s.amount}`);
    await amtLoc.fill(amount);
    // The app computes Amount-in-Rupiah on the amount's `change` event; fill() alone may
    // not fire it before Add Detail reads the footer, leaving amountRupiah (and the
    // subtotal) at 0. Dispatch change explicitly so the footer settles first.
    await amtLoc.dispatchEvent('change');

    const before = await this.page.locator(`${s.table} tbody tr`).count();
    await this.page.click(s.btnAdd);
    // Row committed to <tbody>; footer resets.
    await this.page
      .locator(`${s.table} tbody tr`)
      .nth(before)
      .waitFor({ state: 'attached', timeout: 8_000 });
    // Wait for calculateTotal() to reflect the new row in the subtotal (it runs just
    // after the append, so reading the subtotal immediately can race to 0). Rows are
    // always added with a positive amount, so the subtotal must show a non-zero digit.
    // (The value is Indonesian-formatted, e.g. "5.000.000", so test for any 1-9 digit
    // rather than parsing it numerically here.)
    await this.page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel) as HTMLInputElement | null;
        return !!el && /[1-9]/.test(el.value);
      },
      s.subTotal,
      { timeout: 8_000 },
    );
  }

  /** Parse an Indonesian-formatted number string ("1.000.000,50") to a JS number. */
  private parseIdNumber(raw: string): number {
    const cleaned = raw.replace(/\./g, '').replace(',', '.').replace(/[^0-9.-]/g, '');
    return Number(cleaned) || 0;
  }

  /**
   * Fill the footer of a side with all-but-one valid field, leaving `omit` empty (or a
   * negative amount), WITHOUT committing. Used for detail-validation (DT) tests: click
   * Add Detail afterwards and assert the blocking bootbox.
   */
  async fillFooterPartial(
    side: Side,
    omit: 'branch' | 'account' | 'currency' | 'amount' | 'amountNegative' | 'costCenter',
  ): Promise<void> {
    const s = this.side(side);
    const foot = `${s.table} tfoot`;
    if (omit !== 'branch') await this.selectFirstOption(`${foot} ${s.branch}`);
    if (omit !== 'account') await this.pickFirstAccount(side);
    if (omit !== 'currency') {
      await this.selectFirstOption(`${foot} ${s.currency}`, '1');
      await this.page.waitForLoadState('networkidle');
    } else {
      await this.page.selectOption(`${foot} ${s.currency}`, '');
    }
    const ccSel = `${foot} ${s.costCenter}`;
    if (omit === 'costCenter') {
      // leave cost center empty (only meaningful when the field is enabled)
    } else {
      const ccEnabled =
        (await this.page.locator(ccSel).count()) > 0 &&
        !(await this.page.locator(ccSel).isDisabled());
      if (ccEnabled) await this.selectFirstOption(ccSel).catch(() => {});
    }
    if (omit === 'amount') {
      await this.page.fill(`${foot} ${s.amount}`, '');
    } else if (omit === 'amountNegative') {
      await this.page.fill(`${foot} ${s.amount}`, '-100');
    } else {
      await this.page.fill(`${foot} ${s.amount}`, '1000000');
    }
  }

  async clickAdd(side: Side): Promise<void> {
    await this.page.click(this.side(side).btnAdd);
  }

  /**
   * On the current authorize/update form, returns true when the future-date guard (J1)
   * would block submission: the logged-in user is form-authorized, the future-date
   * setting is ON, and the record's date is after today. In that state Approve / Reject /
   * Save cannot complete (a future-date bootbox fires instead).
   */
  async submitBlockedByFutureDate(): Promise<boolean> {
    const c = await this.readFormConfig();
    const truthy = (v?: string) => !!v && v !== '0' && v.toLowerCase() !== 'false';
    if (!(truthy(c.authAccess) && truthy(c.futureDateSetting))) return false;
    const dateVal = await this.page.locator(this.sel.date).inputValue().catch(() => '');
    return !!dateVal && !!c.currentDate && dateVal > c.currentDate;
  }

  /** Whether the footer cost-center dropdown is enabled (i.e. the user has a cost center). */
  async costCenterRequired(side: Side = 'debit'): Promise<boolean> {
    const s = this.side(side);
    const ccSel = `${s.table} tfoot ${s.costCenter}`;
    if ((await this.page.locator(ccSel).count()) === 0) return false;
    return !(await this.page.locator(ccSel).isDisabled());
  }

  // --- composite create ------------------------------------------------------

  /** Add one balanced debit + credit pair of equal `amount`. Sets `date` first. */
  async fillBalanced(opts: { date: string; amount?: string }): Promise<void> {
    const amount = opts.amount ?? '1000000';
    await this.setDate(opts.date);
    await this.addRow('debit', amount);
    await this.addRow('credit', amount);
  }

  async setAdditionalInfo(text: string): Promise<void> {
    await this.page.fill(this.sel.additionalInfo, text);
  }

  async save(): Promise<void> {
    await this.page.click(this.sel.btnSave);
  }

  /** Numeric value of a subtotal field (Indonesian thousands/decimal format). */
  async subTotal(side: Side): Promise<number> {
    return this.parseIdNumber(await this.page.locator(this.side(side).subTotal).inputValue());
  }

  async difference(): Promise<number> {
    return this.parseIdNumber(await this.page.locator(this.sel.difference).inputValue());
  }

  // --- grid helpers ----------------------------------------------------------

  /**
   * Navigate to the index with the date range filter cleared. The controller defaults
   * dateFrom/dateTo to the current month, which would hide records dated outside it.
   */
  async openListNoDateFilter(): Promise<void> {
    const params = new URLSearchParams({
      'TrMemorialJournalHeadForm[dateFrom]': '',
      'TrMemorialJournalHeadForm[dateTo]': '',
    });
    await this.page.goto(`${this.baseRoute}?${params.toString()}`);
  }

  /** One-shot: clear date filter + apply a transaction-number filter. */
  async openListFilteredByNum(num: string): Promise<void> {
    const params = new URLSearchParams({
      'TrMemorialJournalHeadForm[dateFrom]': '',
      'TrMemorialJournalHeadForm[dateTo]': '',
      'TrMemorialJournalHeadForm[memorialJournalNum]': num,
    });
    await this.page.goto(`${this.baseRoute}?${params.toString()}`);
    await this.page.waitForLoadState('networkidle');
  }

  /** Delete a record from the grid: filter to it, click delete, accept bootbox confirm. */
  async deleteFromGrid(num: string): Promise<void> {
    await this.openListFilteredByNum(num);
    await this.page.locator('a[data-action="delete"]').first().click();
    await this.page.locator('.bootbox').waitFor({ state: 'visible', timeout: 8_000 });
    await this.page.locator('.bootbox').getByRole('button', { name: /yes/i }).click();
    await this.page.waitForLoadState('networkidle');
  }

  /** Approve on the authorize page: btnApprove has data-confirm -> bootbox confirm. */
  async approveRecord(): Promise<void> {
    await this.page.click(this.sel.btnApprove);
    await this.page.locator('.bootbox').waitFor({ state: 'visible', timeout: 8_000 });
    await this.page.locator('.bootbox').getByRole('button', { name: /yes/i }).click();
    await this.page.waitForLoadState('networkidle');
  }

  /**
   * Reject on the authorize page. btnReject opens the #rejectConfirm modal; for a
   * Waiting-For-Approval record a reason is required (btnRejectSubmit stays disabled
   * until reason is typed). Pass a reason to fill it.
   */
  async rejectRecord(reason?: string): Promise<void> {
    await this.page.click(this.sel.btnReject);
    await this.page.locator('#rejectConfirm').waitFor({ state: 'visible', timeout: 8_000 });
    const reasonField = this.page.locator(this.sel.reason);
    if (reason && (await reasonField.isVisible().catch(() => false))) {
      await reasonField.fill(reason);
    }
    await this.page.click(this.sel.btnRejectSubmit);
    await this.page.waitForLoadState('networkidle');
  }
}

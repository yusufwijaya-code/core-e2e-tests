import { Page } from '@playwright/test';
import { GridPage } from '../GridPage';

/**
 * Employee Advance Payment menu page object.
 *
 * Selectors verified from fnb-backend/views/employee-advance-payment/_form.php.
 * Yii2 auto-generated IDs (#tremployeeadvanceform-*) depend on the form-model class
 * name; keep them centralized here so a change only needs editing in one place.
 */
export interface EmployeeAdvanceInput {
  date: string;
  employee: string; // employee code, selected via the browse modal
  branch: string; // option value of #branchIDHead
  currency: string; // option value of #currencyIDHead
  coa: string; // option value of #coaNoInput
  total: string;
}

export class EmployeeAdvancePage extends GridPage {
  constructor(page: Page) {
    super(page, 'employee-advance-payment');
  }

  readonly sel = {
    form: '#form-employee-advance-payment',
    date: '#tremployeeadvanceform-employeeadvancedate',
    employeeCode: '#employeeCodeHead',
    employeeName: '#employeeNameHead',
    branch: '#branchIDHead',
    currency: '#currencyIDHead',
    rate: '#rateHead',
    dueDay: '#dueDayHead',
    coa: '#coaNoInput',
    total: '#tremployeeadvanceform-employeeadvancetotal',
    additionalInfo: '#tremployeeadvanceform-additionalinfo',
    browseEmployee: '.ModalDialogButton',
    btnSave: '#btnSave',
    btnSavePrint: '#btnSavePrint',
    btnApprove: '#btnApprove',
    btnReject: '#btnReject',
  };

  /** Open the employee browse modal and pick an employee by code. */
  async browseEmployee(code: string): Promise<void> {
    await this.page.click(this.sel.browseEmployee);
    // [VERIFY] Adjust the row selector to your browse modal markup.
    await this.page.click(`[data-return-transnum="${code}"], a:has-text("${code}")`);
  }

  /**
   * Set the DateControl value. The widget keeps the submit value in a HIDDEN input
   * (id = ...employeeadvancedate), which the form's beforeSubmit validation reads
   * (string compare, Y-m-d). Set it directly and fire change.
   */
  async setDate(date: string): Promise<void> {
    await this.page.locator(this.sel.date).evaluate((el, v) => {
      const input = el as HTMLInputElement;
      input.value = v;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, date);
  }

  /** Fill a valid create form. Assumes the referenced master data exists in the tenant. */
  async fillValid(input: EmployeeAdvanceInput): Promise<void> {
    await this.setDate(input.date);
    await this.browseEmployee(input.employee);
    await this.page.selectOption(this.sel.branch, input.branch);
    await this.page.selectOption(this.sel.currency, input.currency);
    await this.page.selectOption(this.sel.coa, input.coa);
    await this.page.fill(this.sel.total, input.total);
  }

  /**
   * Select the first real (non-empty) option of a <select>. If `prefer` is given and
   * present, choose it. Returns the chosen value. The options were already filtered by
   * PHP (active / user-accessible / Cash-Bank), so any real option is valid.
   */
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

  /** Open the browse modal and pick the first employee row; returns the employee code. */
  async pickFirstEmployee(): Promise<string> {
    await this.page.click(this.sel.browseEmployee);
    const row = this.page.locator('#ModalDialogBody tr:has(.ModalDialogSelect)').first();
    await row.click();
    // Row click fills the hidden #employeeCodeHead and closes the modal.
    await this.page.waitForFunction(
      (sel) => {
        const el = document.querySelector(sel) as HTMLInputElement | null;
        return !!el && el.value.trim() !== '';
      },
      this.sel.employeeCode,
    );
    return this.page.locator(this.sel.employeeCode).inputValue();
  }

  /**
   * Fill a valid create form by reading valid values straight from the rendered page —
   * no hardcoded master data, no DB queries needed. Pass overrides for negative tests.
   *
   * `coaNo`: force-select a specific COA value (e.g. coaNoOy for J4/J5 tests).
   *          Falls through to the first real option when the value is not in the list.
   */
  async fillValidAuto(opts?: { date?: string; total?: string; coaNo?: string }): Promise<void> {
    if (opts?.date) await this.setDate(opts.date);
    await this.pickFirstEmployee();
    await this.selectFirstOption(this.sel.branch);
    await this.selectFirstOption(this.sel.currency, '1'); // prefer IDR (rate becomes 1)
    await this.selectFirstOption(this.sel.coa, opts?.coaNo);
    await this.page.fill(this.sel.total, opts?.total ?? '1000000');
  }

  /**
   * Fill the create form WITHOUT picking an employee — for C2 negative test.
   * All other fields are filled with auto-picked valid values.
   */
  async fillWithoutEmployee(opts?: { date?: string; total?: string }): Promise<void> {
    if (opts?.date) await this.setDate(opts.date);
    // Intentionally skip pickFirstEmployee()
    await this.selectFirstOption(this.sel.branch);
    await this.selectFirstOption(this.sel.currency, '1');
    await this.selectFirstOption(this.sel.coa);
    await this.page.fill(this.sel.total, opts?.total ?? '1000000');
  }

  /** Read the validation config the form embeds in its inline <script>. */
  async readFormConfig(): Promise<{
    endPeriod?: string;
    currentDate?: string;
    authAccess?: string;
    futureDateSetting?: string;
    coaNoOy?: string;
    minLimitOy?: string;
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
      coaNoOy: grab(/var coaNoOy = '([^']*)'/),
      minLimitOy: grab(/var minLimitOy = ([^;]+);/),
    };
  }

  /**
   * Compute a transaction date the form will accept: >= end period and, when future
   * dates are blocked (authAccess && futureDateSetting), <= today. Throws if no such
   * date exists (end period is in the future AND future dates are blocked).
   */
  async computeValidDate(): Promise<string> {
    const c = await this.readFormConfig();
    const today = c.currentDate ?? '';
    const end = c.endPeriod ?? '0000-00-00';
    const truthy = (v?: string) => !!v && v !== '0' && v.toLowerCase() !== 'false';
    const futureBlocked = truthy(c.authAccess) && truthy(c.futureDateSetting);

    if (today >= end) return today; // today is on/after end period -> valid
    if (!futureBlocked) return end; // end period is in the future, but future dates allowed
    throw new Error(
      `No valid transaction date: end period (${end}) is after today (${today}) and future dates are blocked.`,
    );
  }

  async save(): Promise<void> {
    await this.page.click(this.sel.btnSave);
  }

  /**
   * Navigate to the index with the date range filter explicitly cleared.
   *
   * The controller pre-sets dateFrom/dateTo to the current month by default:
   *   $model->dateFrom = date('01-m-Y');
   *   $model->dateTo   = date('d-m-Y');
   *
   * Any record whose transaction date falls outside the current month would be
   * invisible when we then apply a text filter by transaction number. Passing
   * empty dateFrom/dateTo via query params overrides the session defaults so the
   * search is date-unrestricted.
   */
  async openListNoDateFilter(): Promise<void> {
    const params = new URLSearchParams({
      'TrEmployeeAdvanceForm[dateFrom]': '',
      'TrEmployeeAdvanceForm[dateTo]': '',
    });
    await this.page.goto(`${this.baseRoute}?${params.toString()}`);
  }

  /**
   * Force the rate field to zero regardless of the readonly state.
   * Used to trigger J3 validation (rate must be > 0) when the currency is IDR
   * which normally locks the rate to 1 and makes the field readonly.
   */
  async forceRateZero(): Promise<void> {
    await this.page.locator(this.sel.rate).evaluate((el) => {
      const input = el as HTMLInputElement;
      input.removeAttribute('readonly');
      input.value = '0';
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }

  /**
   * Delete a record from the index grid.
   *
   * Navigates directly with dateFrom/dateTo cleared AND the transaction number
   * filter applied in one request — avoids the default monthly date range
   * excluding records created outside the current month.
   * Then clicks the delete link and accepts the bootbox confirm.
   */
  async deleteFromGrid(num: string): Promise<void> {
    // One-shot navigation: clear date filter + apply transaction number filter
    const params = new URLSearchParams({
      'TrEmployeeAdvanceForm[dateFrom]': '',
      'TrEmployeeAdvanceForm[dateTo]': '',
      'TrEmployeeAdvanceForm[employeeAdvanceNum]': num,
    });
    await this.page.goto(`${this.baseRoute}?${params.toString()}`);
    await this.page.waitForLoadState('networkidle');
    await this.page.locator('a[data-action="delete"]').first().click();
    // bootbox confirm appears (yii.confirm override)
    await this.page.locator('.bootbox').waitFor({ state: 'visible', timeout: 8_000 });
    await this.page.locator('.bootbox').getByRole('button', { name: /yes/i }).click();
    await this.page.waitForLoadState('networkidle');
  }

  /**
   * Click Approve on the current authorize page and confirm via bootbox.
   * btnApprove carries data-confirm which triggers yii.confirm → bootbox.
   */
  async approveRecord(): Promise<void> {
    await this.page.click(this.sel.btnApprove);
    await this.page.locator('.bootbox').waitFor({ state: 'visible', timeout: 8_000 });
    await this.page.locator('.bootbox').getByRole('button', { name: /yes/i }).click();
    await this.page.waitForLoadState('networkidle');
  }

  /**
   * Click Reject on the current authorize page and confirm via bootbox.
   */
  async rejectRecord(): Promise<void> {
    await this.page.click(this.sel.btnReject);
    await this.page.locator('.bootbox').waitFor({ state: 'visible', timeout: 8_000 });
    await this.page.locator('.bootbox').getByRole('button', { name: /yes/i }).click();
    await this.page.waitForLoadState('networkidle');
  }
}

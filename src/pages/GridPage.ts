import { Page } from '@playwright/test';

/**
 * Base grid/list page object. Reusable across menus via the `baseRoute` constructor arg.
 *
 * URL patterns (Yii2). The transaction number is ALPHANUMERIC, so Yii uses the
 * query-param form (the pretty `<id:\d+>` rule only matches digits):
 *   list      : {baseRoute}
 *   create    : {baseRoute}/create
 *   view      : {baseRoute}/view?id={num}
 *   update    : {baseRoute}/update?id={num}
 *   authorize : {baseRoute}/authorize?id={num}
 */
export class GridPage {
  constructor(
    protected readonly page: Page,
    protected readonly baseRoute: string,
  ) {}

  async openList(): Promise<void> {
    await this.page.goto(this.baseRoute);
  }

  async openCreate(): Promise<void> {
    await this.page.goto(`${this.baseRoute}/create`);
  }

  async openView(num: string): Promise<void> {
    await this.page.goto(`${this.baseRoute}/view?id=${encodeURIComponent(num)}`);
  }

  async openUpdate(num: string): Promise<void> {
    await this.page.goto(`${this.baseRoute}/update?id=${encodeURIComponent(num)}`);
  }

  async openAuthorize(num: string): Promise<void> {
    await this.page.goto(`${this.baseRoute}/authorize?id=${encodeURIComponent(num)}`);
  }

  /**
   * Apply a Kartik GridView column filter.
   * `inputName` is the full HTML name, e.g. TrEmployeeAdvanceForm[employeeAdvanceNum].
   */
  async filter(inputName: string, value: string): Promise<void> {
    await this.page.fill(`[name="${inputName}"]`, value);
    await this.page.keyboard.press('Enter');
  }
}

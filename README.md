# core-e2e-tests

**Local-only** UI end-to-end tests. They drive the **fnb-backend** PHP UI in a real
browser (Chromium via Playwright). fnb-backend in turn calls **go-core-api**. Nothing in
the two application repositories is modified — only local config (`params_local.php`).

> **WARNING — LOCAL USE ONLY.** A guard aborts the run if `FNB_BASE_URL` is not
> `localhost` / `127.0.0.1`. Never point this suite at staging or production.

---

## 1. Prerequisites (local services must be running)

| Service | Requirement | Notes |
|---------|-------------|-------|
| MySQL | Local instance with a tenant database | DB name must contain `fnb_dev` or your local tenant name |
| go-core-api | Running locally | Check `go-core-api/app.local.env` → `APP_PORT` **[VERIFY]** |
| fnb-backend | Running under Apache | **[VERIFY]** the exact base URL |
| Node.js | LTS version | One-time install: `node -v` to confirm |

---

## 2. Point fnb-backend at the local go-core-api

Create or edit `C:\Apache24\htdocs\fnb-backend\config\params_local.php`:

```php
<?php
return [
    // Match the port from go-core-api/app.local.env (APP_PORT).
    'apiBaseUrl'   => 'http://localhost:3014',
    'apiReportUrl' => 'http://localhost:3014',
];
```

This is configuration only — the file is gitignored and no source code is changed.

### Captcha / Turnstile note

On local it is already **off** by default (`turnstyle.siteKey = ''` in `params.php`).
**[VERIFY]** test users have never triggered a failed-login lockout — locked accounts
may show a Turnstile challenge even locally. Use clean test accounts.

---

## 3. Create two local test users

| Role | Form authorization for Employee Advance Payment | Fixture name |
|------|--------------------------------------------------|--------------|
| Authorizer | **Yes** (can Approve / Reject) | `asAuthorizer` |
| Operator | **No** | `asOperator` |

Create both users in your local tenant with the access levels above, then put their
credentials in `.env.local` (step 5).

---

## 4. Install dependencies and Chromium

```powershell
cd C:\Apache24\htdocs\core-e2e-tests
npm install
npm run install:browsers        # downloads Playwright's bundled Chromium (one-time)
```

---

## 5. Create and fill `.env.local`

```powershell
Copy-Item .env.local.example .env.local
```

Open `.env.local` and fill in your values:

```env
# [VERIFY] your local fnb-backend URL — with or without /web depending on Apache config
FNB_BASE_URL=http://localhost/fnb-backend

# [VERIFY] go-core-api port (from app.local.env → APP_PORT)
GO_API_URL=http://localhost:3014

# Test user credentials (the two users you created in step 3)
QA_AUTHORIZER_USER=qa_authorizer
QA_AUTHORIZER_PASS=your_password_here
QA_OPERATOR_USER=qa_operator
QA_OPERATOR_PASS=your_password_here

# Database connection (used for read-only status queries)
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASS=
DB_NAME=fnb_dev1

# Set to true to restore the DB baseline before each run (optional — see section 8)
RESET_DB=false
```

> `FNB_BASE_URL` **must** be `localhost` or `127.0.0.1` — the guard aborts the run
> for any other host.

### Sync DB credentials automatically

If your MySQL credentials live in `go-core-api/app.local.env`, run:

```powershell
node scripts/sync-db-env.cjs
```

This copies `MAIN_DB_*` values into `.env.local` without printing them to the console.

---

## 6. First run — verify login

```powershell
npm run test:login
```

Expected: 1 test green. If it fails:

- Wrong credentials → update `.env.local` `QA_*` values.
- Post-login element not found → the login detection uses URL change away from `/site/login`.
  If your app redirects to a custom URL, update `src/pages/LoginPage.ts`.
- Record correct selectors interactively:
  ```powershell
  npx playwright codegen http://localhost/fnb-backend/site/login
  ```

---

## 7. Run the full suite or per-menu

```powershell
# All menus — headless (no visible browser)
npm test

# All menus — browser visible
npm run test:headed

# Employee Advance Payment only
npm run test:eap
npm run test:eap:headed

# Memorial Journal only
npm run test:mj
npm run test:mj:headed

# Login smoke only
npm run test:login

# Open the last HTML report (traces + screenshots + video)
npm run report

# Delete all test results and reports
npm run clean
```

---

## 8. Optional: database reset for repeatable runs

Financial transactions write journal entries. To re-run the suite cleanly, restore a
DB baseline before each run.

```powershell
# 1. Seed master data in your tenant, then dump it as a baseline (do this once)
mysqldump -u root fnb_dev1 > C:\Apache24\htdocs\core-e2e-tests\baseline\fnb_dev1.sql

# 2. Enable restore in .env.local
# RESET_DB=true
```

`global-setup.ts` restores the dump before the suite runs when `RESET_DB=true`.

---

## 9. Adjust test data if needed

The test suite auto-picks master data from the rendered page (dropdowns, browse modals)
so most cases work without configuration. You only need to edit
`src/fixtures/data/employee-advance-payment.json` if:

- `dateBeforeEndPeriod` needs to be before your actual end period date.
- `oy.*` fields are needed for J4/J5 tests (OY payment account) — leave as-is to skip.

---

## 10. When adding a new menu

1. Create test files:
   ```
   tests/nama-menu/
     main.spec.ts
     COVERAGE.md
   src/pages/menu/NamaMenuPage.ts
   ```

2. Add commands to `package.json`:
   ```json
   "test:nama-menu": "playwright test tests/nama-menu/",
   "test:nama-menu:headed": "playwright test tests/nama-menu/ --headed"
   ```

---

## 11. Verification checklist

- [ ] `npm run test:login` is green.
- [ ] Pointing `FNB_BASE_URL` at a non-local URL makes the run **abort** (guard works).
- [ ] `npm run test:eap` — create + validation tests are green (or expected skip for J1/J4/J5 if settings off).
- [ ] `npm run report` opens the HTML report with traces and video.
- [ ] (If using resets) running `npm test` twice in a row stays green.

---

## 12. Troubleshooting

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Run aborts: "FNB_BASE_URL is not local" | URL not localhost | Use `localhost`/`127.0.0.1` in `.env.local` |
| Login test hangs / fails | Wrong credentials or CAPTCHA | Update `.env.local` `QA_*`; ensure Turnstile off; use clean accounts |
| `selectOption` fails | Dropdown option value differs from code | Inspect the `<select>` in browser devtools; fix `data.json` |
| Browse employee click fails | Modal row selector changed | Update `pickFirstEmployee()` in `EmployeeAdvancePage.ts` via `codegen` |
| Client modal assertion fails | Wording differs (bootbox vs SweetAlert) | Adjust the `/regex/` in the spec |
| DB query error | Wrong credentials or DB name | Fix `DB_*` in `.env.local`; verify with `node scripts/employee-advance-payment/discover.cjs` |
| API calls fail behind the UI | `apiBaseUrl` not pointing locally | Fix `fnb-backend/config/params_local.php` |
| Tests create data that clashes | Stale DB state | Enable `RESET_DB=true` and create a baseline dump |

---

## 13. Important reminders

- **Coverage limit:** UI tests verify user-facing behaviour, NOT server-side-only Go guards
  (G1–G16). See `tests/employee-advance-payment/COVERAGE.md`. "All green" ≠ "all server
  guards enforced".
- **Local only:** never repurpose this suite for shared/staging environments.
- **Selectors:** Yii2 auto-generated IDs (`#tremployeeadvanceform-*`) change if the PHP
  model class is renamed — update them in the Page Object files, not in the spec files.

---

## Project layout

```
playwright.config.ts               global config, Chromium, local guard
.env.local                         your local credentials (gitignored)
.env.local.example                 template — copy to .env.local

src/
  guard.ts                         aborts if not localhost or non-test DB
  pages/
    LoginPage.ts                   login flow (handles "already logged in" dialog)
    GridPage.ts                    openList / openCreate / openView / openUpdate / openAuthorize / filter
    FormPage.ts                    flash / bootbox modal assertions and helpers
    menu/
      EmployeeAdvancePage.ts       EAP selectors, fillValidAuto, delete/approve/reject flows
      MemorialJournalPage.ts       MJ selectors, double-entry debit/credit rows, browse-account flow
  fixtures/
    auth.ts                        asAuthorizer / asOperator role-based login fixtures
    db.ts                          read-only DB queries (findEapNumsByStatus, findMjNumsByStatus)
    global-setup.ts                restores DB baseline when RESET_DB=true
    data/
      employee-advance-payment.json  test dataset (dates, totals, OY config)
      memorial-journal.json          test dataset (amounts, edge values)
    uploads/
      test-upload.xlsx             valid Excel fixture for upload tests
      wrong-format.txt             invalid format fixture for upload rejection test

tests/
  login.spec.ts                    smoke: login as authorizer
  employee-advance-payment/
    main.spec.ts                   37 cases across create, search/filter, view,
                                   update, hide/show, delete, authorize
    upload.spec.ts                 5 cases: Upload A (Excel) + Upload B (attachment)
    COVERAGE.md                    what is / isn't covered
  memorial-journal/
    main.spec.ts                   double-entry create + validation + filter + view +
                                   update + hide/show + delete + authorize + edge
    upload.spec.ts                 index Upload modal, required-file, wrong-format
    COVERAGE.md                    what is / isn't covered

scripts/
  sync-db-env.cjs                  general: copies DB credentials from go-core-api/app.local.env
  employee-advance-payment/
    discover.cjs                   EAP: schema discovery, sample records per status
```

## Test case summary

### Employee Advance Payment

| Group | Cases | Key scenarios |
|-------|-------|---------------|
| Create | 9 | Happy path, J1–J6 client-side validations, C2 missing employee |
| Search/Filter | 6 | Grid, filter by num, empty state, employee dropdown, clear, SQL-injection chars |
| View | 3 | Breadcrumb, readonly, Released = no buttons |
| Update | 3 | Loads for New, Released blocked, J2 on update form |
| Hide/Show | 5 | Role buttons, status guards, delete link visibility |
| Delete | 2 | D1 create+delete, D2 Released blocked (JS alert) |
| Authorize | 3 | Approve, Reject, fake ID shows error |
| Upload | 5 | Excel modal, wrong format, valid xlsx, attachment ×2 |
| Login | 1 | Smoke login |
| **Total** | **37** | |

### Memorial Journal (double-entry)

| Group | Cases | Key scenarios |
|-------|-------|---------------|
| Create | 5 | Balanced single/multi-line, subtotal & difference math, additionalInfo |
| Validation | 8 | J9 balance, one-sided block, J1 future date, DT1–DT6 detail rules |
| Search/Filter | 5 | Grid+toolbar, filter by num, empty state, clear, SQL-injection chars |
| View | 2 | Read-only (no Save/Add), Authorized = no Approve/Reject |
| Update | 3 | Loads for New, balance re-enforced, Authorized access guard |
| Hide/Show | 5 | Authorizer vs operator buttons, wrong-status redirect, toolbar |
| Delete | 3 | Create+delete, multi-delete & multi-print require selection |
| Authorize | 4 | Approve, Reject, non-existent authorize/view error |
| Edge | 4 | Date=today, decimal balance, special chars, non-existent view |
| Upload | 3 | Index modal, required file, wrong-format rejected |
| **Total** | **42** | Full test-case doc: `claude-skills/test-case/memorial-journal-test-case.md` |
# core-e2e-tests

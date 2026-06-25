# Memorial Journal — Coverage

UI end-to-end coverage for the `accounting/memorial-journal` menu, driven through the
fnb-backend PHP UI (which calls go-core-api on :3014). **UI tests verify user-facing
behaviour, NOT server-side-only Go guards.**

## Covered via the UI

| Area | Cases | Notes |
|------|-------|-------|
| Create happy path | C1, C2, C3/C4, C5, C7, C8 | Balanced single & multi-line; subtotal & difference math |
| Balance rule (J9) | J9, U3 | `subTotal1 == subTotal2` enforced client-side on create & update |
| One-sided journal | J6 | Submitting with an empty side is blocked (balance / detail rule) |
| Future date (J1) | J1 | Only when `authAccess && futureDateSetting` are ON; else skipped |
| Detail validation | DT1–DT6 | Select Branch / Account / Currency, Amount blank, Amount > 0, Cost Center |
| Search & filter | F1, F2, F4, F5, F6 | Grid loads; filter by num; empty state; clear; SQL-injection-safe |
| View | V1/V2, V3 | Read-only (no Save/Add); Authorized has no Approve/Reject |
| Update | U1, U3, U5 | Form loads; balance re-enforced; Authorized access guard observed |
| Hide/Show & role | H1, H3, H4, H5/H6, A4 | Authorizer vs operator buttons; wrong-status redirect; toolbar |
| Delete | D1, D3, D4 | Create→delete; multi-delete & multi-print require a selection |
| Authorize / Reject | A1, A2, A5 | Approve & reject New record; non-existent num → error |
| Upload | UL1, UL2, UL4 | Modal opens; required file; wrong-format rejected |
| Edge | E2, E3, E7, E8 | Date = today; decimal balance; non-existent view; special chars |

## NOT verifiable via the UI (server-side-only — out of scope)

| Guard | Why the UI can't reach it |
|-------|---------------------------|
| Branch / cost-center / project / currency access | Dropdowns only list active / user-accessible master data |
| Cash/Bank or non-module COA restriction | The account browse modal only lists valid accounts |
| End-period enforcement at the API | The DateControl picker sets `startDate = endPeriod`, blocking earlier dates client-side first (E1). The controller also blocks update/authorize of past-period records, but seeding such a record needs a closed period. |
| Bank-reconciliation delete/update block | Requires a transaction already reconciled in bank reconciliation |
| Approval-flow "only creator can change" | Requires a seeded `ms_approvalflowhead` for Memorial Journal |
| Concurrency guard (`editedDate` mismatch) | Needs two simultaneous edit sessions on one record |
| Reject-reason required on Waiting (A3) | `btnRejectSubmit` is disabled until a reason is typed; needs a Waiting record (skipped when none exist) |
| Released-status behaviour | Tenant `fnb_dev1` currently has no Released (27) memorial journals |
| Valid Excel bulk import (UL3) | Needs a template matching the tenant's master data; left to manual verification |

## Data dependencies (tests `test.skip` with a reason when absent)

- A **New / Authorized / Waiting / Rejected** record per status — looked up read-only from
  `tr_memorialjournalhead` via `findMjNumsByStatus()` (`TENANT_DB_NAME = fnb_dev1`).
- The **operator** account (`QA_OPERATOR_*`) needs create access for the Authorize group;
  the **authorizer** (`QA_AUTHORIZER_*`) needs Memorial Journal form authorization.
- `authAccess` + `Transaction → Future Date` setting ON for J1.
- `External Storage → Flag Active` ON for the attachment-validation cases (J2/J3, UL5).

> All assertions match **substrings** (regex) because errors are bootbox modals / flash
> alerts, never inline — and the wording drifts.

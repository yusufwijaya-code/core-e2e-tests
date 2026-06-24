# Coverage: Employee Advance Payment (UI E2E)

This document records what the UI E2E suite **can** and **cannot** verify for this menu.

## Covered — happy path

| ID | Scenario | File |
|----|----------|------|
| C1 | Valid create succeeds (flash success) | main.spec.ts |

## Covered — negative (validation blocked)

| ID | Scenario | Block mechanism | File |
|----|----------|-----------------|------|
| J1 | Future date blocked (skip if setting OFF) | bootbox modal | main.spec.ts |
| J2 | Date before end period blocked | bootbox modal | main.spec.ts |
| J3 | Rate = 0 blocked | bootbox modal | main.spec.ts |
| J4 | OY CoA + decimal total blocked (skip if OY not configured) | bootbox modal | main.spec.ts |
| J5 | OY CoA + below-minimum total blocked (skip if OY not configured) | bootbox modal | main.spec.ts |
| J6 | Zero total blocked | bootbox modal | main.spec.ts |
| C2 | Missing employee - server rejects (no success flash) | server error | main.spec.ts |
| U2 | Update Released record - server redirects + flash error | server redirect | main.spec.ts |
| U3 | J2 date validation also applies on update form | bootbox modal | main.spec.ts |
| D2 | Delete blocked for Released record - JS shows regularAlert | bootbox alert | main.spec.ts |

## Covered — search & filter

| ID | Scenario | File |
|----|----------|------|
| F1 | Grid loads (Kartik GridView table visible) | main.spec.ts |
| F2 | Filter by transaction number - only matching row shown | main.spec.ts |
| F3 | Filter with no match - empty grid state | main.spec.ts |
| F4 | Filter by employee dropdown - results filtered, no crash | main.spec.ts |
| F5 | Navigate to index - filter input cleared | main.spec.ts |
| F6 | Filter with special characters (SQL-injection attempt) - no crash | main.spec.ts |

## Covered — view

| ID | Scenario | File |
|----|----------|------|
| V1 | View page loads with transaction number in breadcrumb | main.spec.ts |
| V2 | View is readonly: no Save button, has Cancel | main.spec.ts |
| V3 | View of Released record has no Approve or Reject buttons | main.spec.ts |

## Covered — update

| ID | Scenario | File |
|----|----------|------|
| U1 | Update page loads for New record (Save button visible) | main.spec.ts |
| U2 | Update of Released record blocked (redirect + flash error) | main.spec.ts |
| U3 | J2 date validation applies on update form | main.spec.ts |

## Covered — hide/show & status guards

| ID | Scenario | File |
|----|----------|------|
| H1 | Authorizer sees Approve & Reject on New record | main.spec.ts |
| H2 | Operator does NOT see Approve or Reject on New record | main.spec.ts |
| H3 | Authorize page for Released record redirects to index | main.spec.ts |
| H4 | Delete link visible in grid for New record (authorizer) | main.spec.ts |
| H5 | Delete link for Released record carries non-New status | main.spec.ts |

## Covered — delete

| ID | Scenario | File |
|----|----------|------|
| D1 | Create record then delete from grid (bootbox confirm) | main.spec.ts |
| D2 | Delete Released record blocked by JS (bootbox alert shown) | main.spec.ts |

## Covered — authorize

| ID | Scenario | File |
|----|----------|------|
| A1 | Approve a New record - success flash, redirect to index | main.spec.ts |
| A2 | Reject a New record - success flash, redirect to index | main.spec.ts |
| A3 | View non-existent transaction number - 404 or error | main.spec.ts |

## Covered — upload

| ID | Scenario | File |
|----|----------|------|
| UL1 | Upload modal opens on clicking Upload button | upload.spec.ts |
| UL2 | Wrong format (.txt) rejected by server (flash error) | upload.spec.ts |
| UL3 | Valid .xlsx accepted and submitted | upload.spec.ts |
| UL4 | Attachment button visible when External Storage = ON (skip if OFF) | upload.spec.ts |
| UL5 | Attachment modal opens when External Storage = ON (skip if OFF) | upload.spec.ts |

---

## NOT covered — server-side-only Go guards

The UI filters input so these guards cannot be triggered through the normal interface.
Testing them requires bypassing the UI (direct API calls — out of scope for UI-only tests).

| Gap | Server-side guard | Why not reachable via UI |
|-----|-------------------|--------------------------|
| G1 | Block Update on Released | Controller redirects before form renders (tested as U2) |
| G2 | Authorized update requires form auth | UI hides the action for non-authorizer |
| G3/G4/G5 | End-period check (Create/Update/Delete) | UI blocks date client-side first (J2) |
| G6 | Branch access | Dropdown only lists accessible branches |
| G7 | Cash/Bank CoA | Dropdown only lists Cash/Bank accounts |
| G8 | OY limits (server) | UI blocks client-side first (J4/J5) |
| G9/G10 | Currency/employee active | Dropdown/browse only lists active records |
| G11 | Future-date prevention (server) | UI blocks client-side first (J1) |
| G14 | External storage enabled (server) | Attachment button hidden when disabled (UL4) |

## TODO — client-side validations not yet automated

| ID | Scenario | Reason not yet added |
|----|----------|----------------------|
| J7 | Attachment wrong extension / over-size blocked | Requires specific file fixtures |

> Master-data (employee/branch/currency/coa) auto-picked from the rendered form via
> `fillValidAuto()` — no hardcoded IDs. Records by status come from read-only DB queries
> (`findEapNumsByStatus()`). Tests that create records use `computeValidDate()` so they
> never hardcode dates.

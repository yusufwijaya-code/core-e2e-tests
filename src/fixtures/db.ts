import * as fs from 'fs';
import * as path from 'path';
import mysql from 'mysql2/promise';
import { assertTestDatabase } from '../guard';

const BASELINE_PATH = path.join(process.cwd(), 'baseline', 'esb_tenant_test.sql');

/** Status IDs from go-core-api constants/status/status_enum.go */
export const STATUS = { New: 1, Rejected: 2, Authorized: 3, Released: 27 } as const;

export interface EapStatusNums {
  newNum?: string;
  authorizedNum?: string;
  releasedNum?: string;
}

function readOnlyConnection() {
  return mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.TENANT_DB_NAME,
  });
}

/**
 * Read-only lookup of one employee-advance transaction number per status from the tenant
 * DB. Used to drive status / hide-show tests against existing data (no writes). Returns
 * an empty object if TENANT_DB_NAME is not configured.
 */
export async function findEapNumsByStatus(): Promise<EapStatusNums> {
  const db = process.env.TENANT_DB_NAME;
  if (!db) {
    console.log('[db] TENANT_DB_NAME not set — status tests will be skipped.');
    return {};
  }
  const conn = await readOnlyConnection();
  try {
    const pick = async (statusId: number): Promise<string | undefined> => {
      const [rows] = await conn.query(
        `SELECT employeeAdvanceNum AS num FROM \`${db}\`.tr_employeeadvance
         WHERE statusID = ? AND employeeAdvanceNum <> ''
         ORDER BY employeeAdvanceNum DESC LIMIT 1`,
        [statusId],
      );
      const list = rows as Array<{ num: string }>;
      return list[0]?.num;
    };
    return {
      newNum: await pick(STATUS.New),
      authorizedNum: await pick(STATUS.Authorized),
      releasedNum: await pick(STATUS.Released),
    };
  } finally {
    await conn.end();
  }
}

export interface MjStatusNums {
  newNum?: string;
  waitingNum?: string;
  authorizedNum?: string;
  rejectedNum?: string;
  releasedNum?: string;
}

/**
 * Read-only lookup of one memorial-journal transaction number per status from the tenant
 * DB. Drives the status / hide-show tests against existing data (no writes). Returns an
 * empty object if TENANT_DB_NAME is not configured. Table: tr_memorialjournalhead.
 */
export async function findMjNumsByStatus(): Promise<MjStatusNums> {
  const db = process.env.TENANT_DB_NAME;
  if (!db) {
    console.log('[db] TENANT_DB_NAME not set — Memorial Journal status tests will be skipped.');
    return {};
  }
  const conn = await readOnlyConnection();
  try {
    const pick = async (statusId: number): Promise<string | undefined> => {
      const [rows] = await conn.query(
        `SELECT memorialJournalNum AS num FROM \`${db}\`.tr_memorialjournalhead
         WHERE statusID = ? AND memorialJournalNum <> ''
         ORDER BY memorialJournalNum DESC LIMIT 1`,
        [statusId],
      );
      const list = rows as Array<{ num: string }>;
      return list[0]?.num;
    };
    return {
      newNum: await pick(STATUS.New),
      waitingNum: await pick(38), // WaitingForApproval
      authorizedNum: await pick(STATUS.Authorized),
      rejectedNum: await pick(STATUS.Rejected),
      releasedNum: await pick(STATUS.Released),
    };
  } finally {
    await conn.end();
  }
}

/**
 * Read-only lookup of the OY! Payment Account COA number from the tenant DB.
 * Source table: lk_mapcoa (key = 'OY! Payment Account', currencyID = 1 for IDR).
 * Returns undefined when OY integration is not configured for this tenant.
 * Used by J4/J5 tests to reliably find the OY COA without parsing inline JS.
 */
export async function findOyCoaNo(): Promise<string | undefined> {
  const db = process.env.TENANT_DB_NAME;
  if (!db) return undefined;
  const conn = await readOnlyConnection();
  try {
    const [rows] = await conn.query(
      `SELECT coaNo FROM \`${db}\`.lk_mapcoa
       WHERE \`key\` = 'OY! Payment Account' AND currencyID = 1
       LIMIT 1`,
    );
    const list = rows as Array<{ coaNo: string }>;
    return list[0]?.coaNo || undefined;
  } catch {
    return undefined;
  } finally {
    await conn.end();
  }
}

/**
 * Restore the local test tenant from a baseline dump, making the suite idempotent.
 *
 * Create the baseline once with:
 *   mysqldump -u root esb_tenant_test > baseline/esb_tenant_test.sql
 *
 * Only runs against a database whose name contains "test" (see assertTestDatabase).
 * No-op (with a log) if the baseline file is missing, so the suite still runs without it.
 */
export async function restoreBaseline(): Promise<void> {
  assertTestDatabase(process.env.DB_NAME);

  if (!fs.existsSync(BASELINE_PATH)) {
    console.log(`[db] Baseline not found at ${BASELINE_PATH} — skipping restore.`);
    return;
  }

  const sql = fs.readFileSync(BASELINE_PATH, 'utf8');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS,
    database: process.env.DB_NAME,
    multipleStatements: true,
  });
  try {
    await conn.query(sql);
    console.log(`[db] Restored baseline into "${process.env.DB_NAME}".`);
  } finally {
    await conn.end();
  }
}

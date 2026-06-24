// One-off discovery (read-only). Finds the DEV1 tenant DB and sample EAP numbers per status.
// Reads go-core-api/app.local.env for MySQL credentials (not printed).
const fs = require('fs');
const mysql = require('mysql2/promise');

function parseEnv(p) {
  const o = {};
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return o;
}

(async () => {
  const e = parseEnv('C:/Apache24/htdocs/go-core-api/app.local.env');
  const rawHost = e.MAIN_DB_HOST || 'localhost';
  const [host, hostPort] = rawHost.split(':');
  const port = Number(hostPort || e.DB_PORT || 3306);
  console.log('Connecting to', host, port, 'db', e.MAIN_DB_NAME || 'esb_main');
  const conn = await mysql.createConnection({
    host,
    port,
    user: e.MAIN_DB_USERNAME,
    password: e.MAIN_DB_PASSWORD,
    database: e.MAIN_DB_NAME || 'esb_main',
  });

  const [schemas] = await conn.query(
    "SELECT table_schema FROM information_schema.tables WHERE table_name = 'tr_employeeadvance'",
  );
  console.log('SCHEMAS with tr_employeeadvance:', JSON.stringify(schemas));

  for (const s of schemas) {
    const db = s.table_schema || s.TABLE_SCHEMA;
    try {
      const [rows] = await conn.query(
        `SELECT statusID, COUNT(*) AS cnt, MIN(employeeAdvanceNum) AS sampleNum
         FROM \`${db}\`.tr_employeeadvance GROUP BY statusID ORDER BY statusID`,
      );
      console.log(`TENANT ${db} by status:`, JSON.stringify(rows));
    } catch (err) {
      console.log(`TENANT ${db}: ${err.message}`);
    }
  }
  await conn.end();
})().catch((e) => {
  console.error('DISCOVERY ERROR:', e.message);
  process.exit(1);
});

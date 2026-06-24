// One-off: copy local MySQL credentials from go-core-api/app.local.env into .env.local
// (so the read-only DB helper can connect) and set TENANT_DB_NAME. Secrets are not printed.
const fs = require('fs');

function parseEnv(p) {
  const o = {};
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line.trim());
    if (m) o[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return o;
}

const e = parseEnv('C:/Apache24/htdocs/go-core-api/app.local.env');
const [host, hostPort] = (e.MAIN_DB_HOST || 'localhost').split(':');
const port = hostPort || e.DB_PORT || '3306';

const envPath = '.env.local';
const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
const setKey = (k, v) => {
  const i = lines.findIndex((l) => l.startsWith(k + '='));
  if (i >= 0) lines[i] = `${k}=${v}`;
  else lines.push(`${k}=${v}`);
};

setKey('DB_HOST', host);
setKey('DB_PORT', port);
setKey('DB_USER', e.MAIN_DB_USERNAME || 'root');
setKey('DB_PASS', e.MAIN_DB_PASSWORD || '');
setKey('TENANT_DB_NAME', 'fnb_dev1');

fs.writeFileSync(envPath, lines.join('\n'));
console.log('Updated .env.local: DB_HOST, DB_PORT, DB_USER, DB_PASS, TENANT_DB_NAME (values not shown).');

const fs=require('fs');const mysql=require('mysql2/promise');
function p(f){const o={};for(const l of fs.readFileSync(f,'utf8').split(/\r?\n/)){const m=/^([A-Z0-9_]+)\s*=\s*(.*)$/.exec(l.trim());if(m)o[m[1]]=m[2].replace(/^["']|["']$/g,'');}return o;}
(async()=>{const e=p('.env.local');const c=await mysql.createConnection({host:e.DB_HOST,port:+e.DB_PORT,user:e.DB_USER,password:e.DB_PASS,database:e.TENANT_DB_NAME});
const [n]=await c.query("SELECT employeeAdvanceNum num, statusID, branchID FROM tr_employeeadvance WHERE statusID=1 AND employeeAdvanceNum<>'' ORDER BY employeeAdvanceNum DESC LIMIT 6");
console.log('NEW non-empty:',JSON.stringify(n));
const [a]=await c.query("SELECT employeeAdvanceNum num, statusID FROM tr_employeeadvance WHERE statusID=3 AND employeeAdvanceNum<>'' ORDER BY employeeAdvanceNum DESC LIMIT 3");
console.log('AUTHORIZED:',JSON.stringify(a));
await c.end();})().catch(e=>{console.error(e.message);process.exit(1)});

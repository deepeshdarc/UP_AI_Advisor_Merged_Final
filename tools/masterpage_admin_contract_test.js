'use strict';
const fs=require('fs'); const path=require('path'); const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public','MasterPage.html'),'utf8'); const js=fs.readFileSync(path.join(root,'public','MasterPage.js'),'utf8'); const server=fs.readFileSync(path.join(root,'server-improved.js'),'utf8'); const css=fs.readFileSync(path.join(root,'public','MasterPage.css'),'utf8');
const checks=[
 ['MasterPage named correctly',html.includes('<title>ODOP AI Advisor — MasterPage</title>')],
 ['Add record modal exists',html.includes('newRecordModal')],
 ['Validate and Publish controls exist',html.includes('validateNewBtn')&&html.includes('publishNewBtn')],
 ['Browser-local draft storage exists',js.includes('odop_masterpage_new_record_draft')],
 ['Server validation endpoint exists',server.includes('/api/admin/masterpage/validate-record')],
 ['Server publish endpoint exists',server.includes('/api/admin/masterpage/publish-record')],
 ['Publish makes backup first',server.includes('fs.copyFileSync(targetPath')],
 ['Publish blocks protected keys',server.includes('MASTERPAGE_BLOCKED_KEYS')],
 ['Calculation validation exists',server.includes("['inputs','rules','outputs']")&&server.includes('calculation must be an object')],
 ['Snake process flow CSS present',css.includes('.flow-row.reverse')&&css.includes('.flow-node-wrap:not(:last-child)::after')]
];
let pass=0; for(const [n,ok] of checks){console.log(`${ok?'PASS':'FAIL'} | ${n}`); if(ok)pass++;}
console.log(`MasterPage admin contract: ${pass}/${checks.length} PASS`); process.exitCode=pass===checks.length?0:1;

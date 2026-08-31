'use strict';
const fs=require('fs'); const path=require('path'); const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public','MasterPage.html'),'utf8');
const js=fs.readFileSync(path.join(root,'public','MasterPage.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public','MasterPage.css'),'utf8');
const checks=[
 ['MasterPage HTML exists',html.includes('<title>ODOP AI Advisor — MasterPage</title>')],
 ['Admin login present',html.includes('adminKey')&&html.includes('loginBtn')],
 ['Completeness dashboard present',html.includes('statMissing')&&html.includes('missingGrid')],
 ['Data editor present',html.includes('fieldEditor')],
 ['Process flow present',html.includes('processFlow')&&html.includes('processJson')],
 ['Safe add-record wizard present',html.includes('newRecordModal')&&html.includes('publishNewBtn')&&js.includes('/api/admin/masterpage/publish-record')],
 ['Existing admin header contract',js.includes("x-admin-key")],
 ['Existing field-save endpoint used',js.includes('/api/admin/scheme/')&&js.includes('/field/'),],
 ['No direct hard-coded IDs',!/(DIRECTORY-001|CREDIT-001|INFRA-004)/.test(js)],
 ['Flow visual CSS present',css.includes('.flow-track')&&css.includes('.flow-line')&&css.includes('.flow-steps')],
 ['No inline event handler requirement',!/<script[^>]+src=/.test(js)]
];
let pass=0; for(const [n,ok] of checks){console.log(`${ok?'PASS':'FAIL'} | ${n}`);if(ok)pass++;}
console.log(`MasterPage audit: ${pass}/${checks.length} PASS`); process.exitCode=pass===checks.length?0:1;

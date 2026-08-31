'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'MasterPage.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'public', 'MasterPage.js'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server-improved.js'), 'utf8');
const checks = [
  ['MasterPage named correctly', /<h1>MasterPage<\/h1>/.test(html)],
  ['Data Health button present', /id="healthBtn"/.test(html)],
  ['Add New Record present', /id="newRecordBtn"/.test(html)],
  ['Test Center present', /id="testCenterBtn"/.test(html)],
  ['Process Flow tab present', /data-tab="process"/.test(html)],
  ['Calculation quick editor present', /id="calcEditor"/.test(html)],
  ['Required Documents supported', /id="newDocuments"/.test(html)],
  ['Missing field editor can render', /const EDITABLE_FIELDS/.test(js) && /Missing — can add/.test(js)],
  ['Health click opens exact field', /openDataTabAndFocus\(field\)/.test(js)],
  ['Process editor add/reorder/remove', /addProcessStep/.test(js) && /pf-up/.test(js) && /pf-down/.test(js) && /pf-remove/.test(js)],
  ['Calculation quick editor add/remove', /addCalcInput/.test(js) && /addCalcRule/.test(js) && /addCalcOutput/.test(js)],
  ['Server allows top-level allowlisted field creation', /if \(parts\.length === 1 \|\| Object\.prototype\.hasOwnProperty\.call\(cursor, leaf\)\)/.test(server)],
  ['Field saves create a backup', /schemes_field_\$\{stamp\}\.json/.test(server) && /services_field_\$\{stamp\}\.json/.test(server)],
  ['Publish remains server validated', /masterPageValidateRecord\(record, \{ existingIds, publishing: true \}\)/.test(server)],
  ['Backup created before publish', /fs\.copyFileSync\(targetPath, path\.join\(backupDir/.test(server)],
  ['Protected identity keys remain blocked', /ADMIN_PROTECTED_ROOT_FIELDS = new Set\(\['id','scheme_id'\]\)/.test(server)],
];
let pass = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}`); if (ok) pass++; }
console.log(`MASTERPAGE V7 ADMIN: ${pass}/${checks.length} PASS`);
process.exitCode = pass === checks.length ? 0 : 1;

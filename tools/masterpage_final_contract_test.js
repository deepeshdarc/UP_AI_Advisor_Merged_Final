const fs=require('fs'); const path=require('path'); const assert=require('assert');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public','MasterPage.html'),'utf8');
const js=fs.readFileSync(path.join(root,'public','MasterPage.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public','MasterPage.css'),'utf8');
const server=fs.readFileSync(path.join(root,'server-improved.js'),'utf8');
const checks=[
  ['MasterPage page exists', /MasterPage/.test(html)],
  ['Data Health present', /id="healthBtn"/.test(html) && /id="healthPanel"/.test(html)],
  ['Add New Record present', /id="newRecordBtn"/.test(html) && /id="newRecordModal"/.test(html)],
  ['Independent Test Center present', /id="testCenterBtn"/.test(html) && /id="testCenterPanel"/.test(html) && /id="closeTestCenter"/.test(html)],
  ['Change Impact panel present', /id="impactPanel"/.test(html) && /change-impact/.test(js)],
  ['Undo latest endpoint present', /masterpage\/undo-latest/.test(server) && /undoLatestChange/.test(js)],
  ['Delete review guarded by impact', /reviewDelete/.test(js) && /action:'delete'/.test(js)],
  ['Process editor present', /id="processEditor"/.test(html) && /addProcessStep/.test(js)],
  ['Calculation quick editor present', /id="calcEditor"/.test(html) && /collectCalcEditor/.test(js)],
  ['Floating process icons not clipped', /\.step-card\{overflow:visible;\}/.test(css)],
  ['Protected identity fields remain blocked', /ADMIN_PROTECTED_ROOT_FIELDS/.test(server) && /id','scheme_id'/.test(server)],
  ['Admin source verification note editable', /source_verification_note/.test(server)],
  ['Create publish creates backup', /copyFileSync\(targetPath/.test(server) && /publish-record/.test(server)],
  ['Publish is server-validated', /masterPageValidateRecord\(record/.test(server)],
  ['Process save uses impact review', /field:'application_process'/.test(js) && /showImpactReview\(impact/.test(js)],
  ['Calculation save uses impact review', /field:'calculation'/.test(js) && /saveCalculation/.test(js)],
  ['Test Center copies exact Windows commands', /data-test-cmd="npm test -- --runInBand"/.test(html) && /navigator\.clipboard/.test(js)],
  ['Draft remains browser-local', /sessionStorage\.setItem\('odop_masterpage_new_record_draft'/.test(js)],
  ['Change impact recommends tests', /recommendedTests/.test(server) && /npm run benchmark:714/.test(server)],
  ['Reference discovery scans tests/tools', /masterPageFindReferences/.test(server) && /masterPageTestFiles/.test(server)],
];
let pass=0; for(const [name,ok] of checks){ if(ok){console.log('PASS | '+name); pass++;} else console.log('FAIL | '+name); }
console.log(`MasterPage FINAL contract: ${pass}/${checks.length} PASS`);
process.exitCode=pass===checks.length?0:1;

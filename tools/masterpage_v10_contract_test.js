const fs=require('fs');const path=require('path');const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'public','MasterPage.html'),'utf8');
const js=fs.readFileSync(path.join(root,'public','MasterPage.js'),'utf8');
const server=fs.readFileSync(path.join(root,'server-improved.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public','MasterPage.css'),'utf8');
const checks=[
 ['Test Center panel outside create modal', html.indexOf('id="testCenterPanel"')<html.indexOf('<section id="newRecordModal"')],
 ['Test Center trigger exists', /id="testCenterBtn"[^>]*type="button"/.test(html)],
 ['Impact review endpoint exists', /\/api\/admin\/masterpage\/change-impact/.test(server)],
 ['Delete endpoint exists', /app\.delete\('\/api\/admin\/masterpage\/delete-record\/:id'/.test(server)],
 ['Undo endpoint exists', /\/api\/admin\/masterpage\/undo-latest/.test(server)],
 ['Field save asks for impact review', /showImpactReview\(impact\.impact/.test(js)],
 ['Calculation save asks for impact review', /field:'calculation'/.test(js)&&/showImpactReview\(impact\.impact/.test(js)],
 ['Process save asks for impact review', /field:'application_process'/.test(js)&&/showImpactReview\(impact\.impact/.test(js)],
 ['Delete button wired', /deleteRecordBtn.*reviewDelete/.test(js)],
 ['Impact UI styles present', /impact-panel/.test(css)],
 ['Change log is written', /MASTERPAGE_CHANGE_LOG/.test(server)&&/masterPageLogChange/.test(server)],
 ['Backups remain part of field updates', /backupDir/.test(server)&&/field_\$\{stamp\}/.test(server)],
 ['Critical deletion severity', /severity=action==='delete'\?'CRITICAL':'LOW'/.test(server)],
 ['Calculation risk is HIGH', /\['calculation','benefits'/.test(server)],
 ['Test recommendations include regression', /npm test -- --runInBand/.test(server)&&/npm run benchmark:714/.test(server)],
];
let pass=0;for(const [n,ok] of checks){console.log(`${ok?'PASS':'FAIL'} | ${n}`);if(ok)pass++;}
console.log(`MasterPage V10 contract: ${pass}/${checks.length} PASS`);process.exitCode=pass===checks.length?0:1;

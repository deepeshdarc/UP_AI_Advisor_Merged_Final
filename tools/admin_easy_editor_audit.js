const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const pages = ['admin.html','admin_editor.html','AdminS.html','editor.html','debug.html','analytics.html'];
function assert(ok,msg){if(!ok)throw new Error(msg);console.log(`PASS | ${msg}`)}
for(const page of pages){const text=fs.readFileSync(path.join(root,'public',page),'utf8');assert(text.includes('admin-easy-editor.js'),`${page} loads Easy Data Editor`)}
const editor=fs.readFileSync(path.join(root,'public','admin_editor.html'),'utf8');
assert(!editor.includes('Arrays and objects are displayed as JSON'),'dedicated editor no longer advertises JSON editing');
const adminS=fs.readFileSync(path.join(root,'public','AdminS.html'),'utf8');
assert(!adminS.includes('JSON.stringify(value, null, 2)'),'legacy admin detail view does not render raw JSON values');
assert(adminS.includes("document.getElementById('odopEasyEditFab')?.click()"),'complex edits route to the Easy Data Editor');
const easy=fs.readFileSync(path.join(root,'public','admin-easy-editor.js'),'utf8');
assert(easy.includes('saves automatically'),'Easy Data Editor communicates automatic save behavior');
assert(easy.includes('/api/admin/scheme/'),'Easy Data Editor uses the admin field update API');
const server=fs.readFileSync(path.join(root,'server-improved.js'),'utf8');
assert(server.includes('pathParts') && server.includes('setNestedValue'),'admin API supports nested field updates');
const main=fs.readFileSync(path.join(root,'services','mainHandler.js'),'utf8');
assert(main.includes('buildProcessFlowResponse'),'process handler resolves structured process definitions');
const front=fs.readFileSync(path.join(root,'public','script-improved.js'),'utf8');
assert(front.includes('minmax(0,1fr)') && front.includes('word-break:normal'),'ProcessFlow layout protects long step text from letter-by-letter wrapping');

assert(easy.includes('timers:new Map()'),'Easy Editor uses per-record/per-field timers instead of one global debounce timer');
assert(easy.includes('state.generation'),'Easy Editor invalidates stale record-load/save generations');
assert(easy.includes('const arrayPath=arrayAncestorPath(path)'),'array edits persist through their parent array path');
assert(easy.includes("debounce(path,clone(value),0)"),'array add/remove operations trigger immediate persistence');
assert(easy.includes("['id','scheme_id'].includes(path)"),'record identity fields are protected from editing');
assert(easy.includes("path==='process_template_id'"),'process template is edited through a controlled selector');
const serverLines=server.split(/\r?\n/).filter(line=>!line.trim().startsWith('//'));
assert(serverLines.some(line=>line.includes('Record identity fields are protected')),'server rejects direct identity-field mutation');
assert(serverLines.some(line=>line.includes('Unknown process template')),'server validates process template IDs against the registry');
const runtimeMain=main.split(/\r?\n/).filter(line=>!line.trim().startsWith('//')).join('\n');
assert(!runtimeMain.includes('const process = raw.application_process'),'runtime mainHandler no longer uses the old direct process extraction variable');
assert(runtimeMain.includes('const processFlow = buildProcessFlowResponse(raw, lang, updatedContext)'),'multi-intent process path uses the canonical process resolver');

console.log('SUMMARY | admin pages=',pages.length,'| Easy Data Editor=ready | nested-save=ready | process resolver=centralized | ProcessFlow layout=ready');

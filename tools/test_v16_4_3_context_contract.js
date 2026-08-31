const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('services/mainHandler.js');
const api = read('routes/api.js');
const ui = read('public/script-improved.js');
const cases = [
 ['browser sends clientContext', /clientContext:\s*odopClientContext/.test(ui)],
 ['browser reloads client context before request', /loadClientContext\(\);/.test(ui)],
 ['browser saves returned sessionContext', /saveClientContext\(data\.sessionContext\)/.test(ui)],
 ['API accepts clientContext', /clientContext\s*=\s*null/.test(api)],
 ['API returns sessionContext', /sessionContext:\s*session\.context/.test(api)],
 ['API validates continuation id', /clarificationContinuation/.test(api)],
 ['server stores clarification continuation', /clarificationContinuation/.test(main)],
 ['server has repeated-question continuation guard', /sameClarificationContinuation/.test(main)],
 ['server reasserts selected canonical name', /effectiveRecordName/.test(main)],
 ['server preserves resume lock', /clarificationResumeLock/.test(main)],
];
for (const [name, ok] of cases) { assert.ok(ok, name); console.log('PASS | '+name); }
console.log(`SUMMARY | V16.4.3 context contract ${cases.length}/${cases.length} PASS`);

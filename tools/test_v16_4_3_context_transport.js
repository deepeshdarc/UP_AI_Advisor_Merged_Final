const fs = require('fs');
const assert = require('assert');
const frontend = fs.readFileSync(require('path').join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');
const api = fs.readFileSync(require('path').join(__dirname, '..', 'routes', 'api.js'), 'utf8');
const main = fs.readFileSync(require('path').join(__dirname, '..', 'services', 'mainHandler.js'), 'utf8');

const checks = [
  ['frontend sends clientContext', /clientContext\s*:\s*odopClientContext/],
  ['frontend stores server sessionContext', /data\.sessionContext/],
  ['frontend clears client context on new chat', /clearClientContext\(\)/],
  ['api accepts clientContext', /clientContext\s*=\s*null/],
  ['api merges client continuity', /mergeClientResumeContext\(session, clientContext, allSchemes\)/],
  ['api returns sessionContext', /sessionContext:\s*session\.context/],
  ['api validates active canonical ID', /validActive/],
  ['api validates resume-lock canonical ID', /validRecord/],
  ['main handler uses clarification resume lock', /clarificationResumeLock/],
];

let pass = 0;
for (const [name, re] of checks) {
  try { assert.ok(re.test(name.startsWith('api') ? api : name.startsWith('main') ? main : frontend)); console.log(`PASS | ${name}`); pass++; }
  catch (e) { console.log(`FAIL | ${name}`); }
}
console.log(`SUMMARY | V16.4.3 context transport checks ${pass}/${checks.length} PASS`);
process.exitCode = pass === checks.length ? 0 : 1;

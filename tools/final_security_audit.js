'use strict';
const { execFileSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const checks = [
  ['F12 error-response security', 'tools/f12_error_security_test.js'],
  ['F6 upload security', 'tools/f6_upload_security_test.js']
];
let failed = 0;
for (const [label, file] of checks) {
  console.log(`\n=== ${label} ===`);
  try {
    execFileSync(process.execPath, [path.join(root, file)], { cwd: root, stdio: 'inherit' });
  } catch (e) {
    failed++;
  }
}

// Static checks for core runtime code.
const fs = require('fs');
const core = ['server-improved.js', 'routes/api.js', 'services/dynamicCalculator.js', 'services/mainHandler.js'];
for (const rel of core) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8');
  if (/\beval\s*\(/.test(text)) {
    console.error(`❌ ${rel}: eval() detected`); failed++;
  }
  if (/child_process\.(?:exec|execFile|spawn|fork)\s*\(/.test(text)) {
    console.error(`❌ ${rel}: child_process execution detected`); failed++;
  }
}

console.log(`\nSECURITY STATIC AUDIT: ${failed === 0 ? 'PASS' : 'FAIL'}`);
process.exitCode = failed ? 1 : 0;

'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const file = path.join(root, 'services', 'mainHandler.js');
if (!fs.existsSync(file)) {
  console.error(`ERROR: File not found: ${file}`);
  process.exit(1);
}

const src = fs.readFileSync(file, 'utf8');
const old = `const topLen = concreteCalcCandidates.length
                ? Math.max(...concreteCalcCandidates.map(x => x.bestHit.length)) : 0;
            const top = concreteCalcCandidates.filter(x => x.bestHit.length === topLen);`;
const neu = `const topLen = concreteCalcCandidatesV8.length
                ? Math.max(...concreteCalcCandidatesV8.map(x => x.bestHit.length)) : 0;
            const top = concreteCalcCandidatesV8.filter(x => x.bestHit.length === topLen);`;

if (!src.includes('const concreteCalcCandidatesV8')) {
  console.error('ERROR: Expected V9 concreteCalcCandidatesV8 declaration was not found. No changes made.');
  process.exit(2);
}
if (!src.includes(old)) {
  console.error('ERROR: Exact V9 scope-mismatch snippet was not found. No changes made.');
  process.exit(3);
}
if (src.includes(neu)) {
  console.log('ALREADY FIXED: concrete calculation scope names are consistent.');
  process.exit(0);
}

const backup = `${file}.pre_v9_scope_repair.bak`;
if (!fs.existsSync(backup)) fs.copyFileSync(file, backup);
const out = src.replace(old, neu);
fs.writeFileSync(file, out, 'utf8');
console.log('✅ REPAIRED | Only concreteCalcCandidates -> concreteCalcCandidatesV8 in the exact affected block.');
console.log(`Backup: ${backup}`);
console.log(`File:   ${file}`);

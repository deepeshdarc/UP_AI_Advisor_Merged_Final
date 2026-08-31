'use strict';

const fs = require('fs');

const file = 'services\\mainHandler.js';
const backup = 'services\\mainHandler.js.f9_regex_fix_v2_backup';

const src = fs.readFileSync(file, 'utf8');

const startMarker = '    // F9 EARLY URL HARD STOP';
const endMarker = '    const f9EarlyParserHasExplicitEntity';

const start = src.indexOf(startMarker);
const end = src.indexOf(endMarker, start);

if (start < 0 || end < 0) {
    console.error('FATAL: F9 EARLY URL HARD STOP block not found.');
    process.exit(1);
}

const before = src.slice(0, start);
const block = src.slice(start, end);
const after = src.slice(end);

// In this block only:
//   \\s  ->  \s
// This fixes the regex escaping without touching the rest of mainHandler.js.
const fixedBlock = block.replaceAll('\\\\s', '\\s');

if (fixedBlock === block) {
    console.error('NO CHANGE: no \\\\s sequence found inside F9 EARLY URL HARD STOP block.');
    console.error('BLOCK PREVIEW:');
    console.error(block);
    process.exit(1);
}

fs.copyFileSync(file, backup);
fs.writeFileSync(file, before + fixedBlock + after, 'utf8');

console.log('BACKUP CREATED:', backup);
console.log('PATCHED: F9 early URL regex escaping');
console.log('F9 EARLY URL REGEX FIX V2 COMPLETED');
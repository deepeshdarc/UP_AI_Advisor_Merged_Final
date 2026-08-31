'use strict';

const fs = require('fs');

const p = 'services\\mainHandler.js';
const s = fs.readFileSync(p, 'utf8');

const marker = '// F9 EARLY URL HARD STOP';
const pos = s.indexOf(marker);

if (pos < 0) {
    console.error('MARKER NOT FOUND');
    process.exit(1);
}

const from = Math.max(0, pos - 1000);
const to = Math.min(s.length, pos + 3500);

console.log(s.slice(from, to));
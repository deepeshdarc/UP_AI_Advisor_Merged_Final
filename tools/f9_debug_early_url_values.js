'use strict';

const fs = require('fs');

const file = 'services\\mainHandler.js';
const src = fs.readFileSync(file, 'utf8');

const marker = 'const f9EarlyUrlProceduralOnly = (() => {';
const start = src.indexOf(marker);

if (start < 0) {
    console.error('MARKER NOT FOUND');
    process.exit(1);
}

const end = src.indexOf('})();', start);
if (end < 0) {
    console.error('END NOT FOUND');
    process.exit(1);
}

const block = src.slice(start, end + 5);
console.log('--- EXACT F9 EARLY URL BLOCK ---');
console.log(block);
console.log('--- END BLOCK ---');
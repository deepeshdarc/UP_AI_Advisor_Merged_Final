'use strict';

const fs = require('fs');

const p = 'services\\mainHandler.js';
let s = fs.readFileSync(p, 'utf8');

const replacements = [
  {
    from: 'const urls = text.match(/https?:\\\\/\\\\/[^\\\\\\\\s<>()]+/gi) || [];',
    to:   'const urls = text.match(/https?:\\\\/\\\\/[^\\s<>()]+/gi) || [];'
  },
  {
    from: ".replace(/https?:\\\\/\\\\/[^\\\\\\\\s<>()]+/gi, ' ')",
    to:   ".replace(/https?:\\\\/\\\\/[^\\s<>()]+/gi, ' ')"
  },
  {
    from: ".replace(/\\\\\\\\s+/g, ' ')",
    to:   ".replace(/\\s+/g, ' ')"
  },
  {
    from: ".split(/\\\\\\\\s+/)",
    to:   ".split(/\\s+/)"
  }
];

let changed = 0;

for (const r of replacements) {
  if (s.includes(r.from)) {
    s = s.replace(r.from, r.to);
    changed++;
  }
}

if (changed === 0) {
  console.error('NO MATCH: early URL regex strings were not found.');
  process.exit(1);
}

fs.writeFileSync(p, s, 'utf8');

console.log(`PATCHED: ${changed} early URL regex expressions`);
console.log('F9 EARLY URL REGEX FIX COMPLETED');
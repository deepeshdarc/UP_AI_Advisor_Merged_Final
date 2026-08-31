'use strict';

const fs = require('fs');

const file = 'services\\mainHandler.js';
const text = fs.readFileSync(file, 'utf8');

const marker = 'const f9UrlProceduralOnly = (() => {';
const first = text.indexOf(marker);
if (first < 0) {
    throw new Error('First f9UrlProceduralOnly declaration not found.');
}

const second = text.indexOf(marker, first + marker.length);
if (second < 0) {
    console.log('NO DUPLICATE FOUND');
    process.exit(0);
}

// Find the start of the duplicate F9 section.
// Prefer the comment immediately before the second declaration.
let blockStart = text.lastIndexOf('// F9 URL AMBIGUITY FAIL-CLOSED GUARD', second);
if (blockStart < 0) {
    blockStart = text.lastIndexOf('\n', second) + 1;
} else {
    // move to indentation before the comment
    const lineStart = text.lastIndexOf('\n', blockStart);
    blockStart = lineStart >= 0 ? lineStart + 1 : blockStart;
}

// Find the next top-level comment after the duplicate block.
// The duplicate F9 block is a standalone section, so the next
// 4-space comment marks the following section.
const afterSecond = second;
const nextSection = text.indexOf('\n    // ', afterSecond);
if (nextSection < 0) {
    throw new Error('Could not locate end of duplicate F9 block safely.');
}

// Keep the newline before the next section.
const newText =
    text.slice(0, blockStart) +
    '\n' +
    text.slice(nextSection + 1);

fs.writeFileSync(file, newText, 'utf8');

console.log('REMOVED: duplicate F9 URL guard');
console.log('KEPT: first f9UrlProceduralOnly declaration');
console.log('TARGET:', file);
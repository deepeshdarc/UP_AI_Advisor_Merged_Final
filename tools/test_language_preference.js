const assert = require('assert');
const { detectLanguage } = require('../utils/helpers');

const cases = [
  ['hindi me samjhaiye pls', 'hi'],
  ['hindi language pls', 'hi'],
  ['hindi mein bataiye', 'hi'],
  ['please explain in hindi', 'hi'],
  ['PMEGP official portal', 'en'],
  ['ODOP scheme details', 'en'],
];
for (const [q, expected] of cases) {
  const got = detectLanguage(q);
  assert.strictEqual(got, expected, `${q}: expected ${expected}, got ${got}`);
}
console.log(`LANGUAGE DETECTION: ${cases.length}/${cases.length} PASS`);

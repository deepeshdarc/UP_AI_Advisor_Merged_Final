const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { calculateDynamically } = require('../services/dynamicCalculator');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'schemes.json'), 'utf8'));
const record = (data.schemes || []).find(s => s.id === 'CREDIT-001');
assert(record, 'CREDIT-001 missing');

const cases = [
  ['CM-YUVA 2L phase-1 loan cap', 'CM-YUVA me 2 lakh project me kitna loan milega', 1.8],
  ['CM-YUVA 5L phase-1 loan', 'CM-YUVA me 5 lakh project me kitna loan milega', 4.5],
  ['CM-YUVA 6L phase-1 loan ceiling', 'CM-YUVA me 6 lakh project me kitna loan milega', 5],
  ['CM-YUVA 8L phase-1 loan ceiling', 'CM-YUVA me 8 lakh project me kitna loan milega', 5],
  ['CM-YUVA 10L phase-1 loan ceiling', 'CM-YUVA me 10 lakh project me kitna loan milega', 5],
  ['CM-YUVA 12L phase-2 loan', 'CM-YUVA me 12 lakh project me bank loan kitna', 12],
  ['CM-YUVA 20L phase-2 loan', 'CM-YUVA me 20 lakh project me kitna loan milega', 20]
];

for (const [name, question, expected] of cases) {
  const out = calculateDynamically(record, question, 'hi', {});
  const actual = Number(out?.result?.bank_loan);
  assert.ok(Number.isFinite(actual), `${name}: no bank_loan result`);
  assert.ok(Math.abs(actual - expected) < 1e-9, `${name}: expected ${expected}, got ${actual}`);
  console.log(`✅ ${name}: ${actual}`);
}

console.log('✅ CM-YUVA current-rule boundary test: 7/7 PASS');

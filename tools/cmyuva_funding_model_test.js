const assert = require('assert');
const { calculateDynamically } = require('../services/dynamicCalculator');
const d = require('../public/schemes.json');
const r = (d.schemes || d).find(x => x.id === 'CREDIT-001');

function run(project_cost) {
  return calculateDynamically(r, String(project_cost), 'en', { project_cost });
}

const cases = [
  [5, 0.5, 0, 4.5],
  [10, 1, 4, 5],
  [11, 0, 0, 11],
  [20, 0, 0, 20]
];
for (const [cost, margin, own, loanMax] of cases) {
  const out = run(cost);
  assert.strictEqual(Number(out.result.margin_money), margin, `margin mismatch ${cost}`);
  assert.strictEqual(Number(out.result.own_contribution), own, `own contribution mismatch ${cost}`);
  assert.strictEqual(Number(out.result.bank_loan), Math.min(cost-margin, loanMax), `loan mismatch ${cost}`);
  console.log(`✅ CM-YUVA ${cost}L -> margin ${margin}L, own ${own}L, loan ${out.result.bank_loan}L`);
}
console.log('✅ CM-YUVA funding model: 4/4 PASS');

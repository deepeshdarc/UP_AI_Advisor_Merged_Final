const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { mainHandler } = require('../services/mainHandler');
const { extractDeclaredCalculationInputs } = require('../services/semanticInputContract');

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public', 'schemes.json'), 'utf8'));
const schemes = catalog.schemes || catalog;
const tech003 = schemes.find(x => x && x.id === 'TECH-003');

async function run() {
  const parsed = extractDeclaredCalculationInputs('10 lakh and loan amount is 3 lakh', tech003);
  assert.strictEqual(parsed.investment, 10);
  assert.strictEqual(parsed.loan_amount, 3);

  const freshPowerloom = await mainHandler('powerloom me loan ya subsidy', 'hi', {});
  assert.strictEqual(freshPowerloom.mode, 'clarification_needed');
  assert.ok(Array.isArray(freshPowerloom.candidates) && freshPowerloom.candidates.length >= 2);
  assert.ok(!freshPowerloom.candidates.some(c => String(c.id) === 'CREDIT-002'));

  const freshHandloom = await mainHandler('handloom me subsidy kitni', 'hi', {});
  assert.strictEqual(freshHandloom.mode, 'clarification_needed');
  assert.ok(Array.isArray(freshHandloom.candidates) && freshHandloom.candidates.length >= 2);
  assert.ok(!freshHandloom.candidates.some(c => /^CREDIT-/.test(String(c.id))));

  const exact = await mainHandler('PMEGP me 20 lakh project urban general manufacturing', 'hi', {});
  assert.notStrictEqual(exact.mode, 'clarification_needed');
  assert.strictEqual(exact.scheme?.id, 'CREDIT-004');

  console.log('PASS | labeled numeric inputs use declared calculation slots');
  console.log('PASS | powerloom family is scoped before generic finance routing');
  console.log('PASS | handloom family is scoped before generic finance routing');
  console.log('PASS | exact PMEGP calculation routing remains intact');
  console.log('SUMMARY | V18.4 semantic safety 4/4 PASS');
}

run().catch(err => {
  console.error('FAIL | V18.4 semantic safety', err && err.stack ? err.stack : err);
  process.exitCode = 1;
});

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { mainHandler } = require('../services/mainHandler');
const { extractDeclaredCalculationInputs } = require('../services/semanticInputContract');

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

async function main() {
  const schemesPath = path.join(__dirname, '..', 'public', 'schemes.json');
  const servicesPath = path.join(__dirname, '..', 'public', 'services.json');
  const calculatorPath = path.join(__dirname, '..', 'services', 'dynamicCalculator.js');

  const before = {
    schemes: sha256File(schemesPath),
    services: sha256File(servicesPath),
    calculator: sha256File(calculatorPath)
  };

  const catalog = JSON.parse(fs.readFileSync(schemesPath, 'utf8'));
  const schemes = catalog.schemes || catalog;
  const tech003 = schemes.find(x => x && x.id === 'TECH-003');
  assert.ok(tech003?.calculation?.inputs, 'TECH-003 calculation metadata missing');

  const labeled = extractDeclaredCalculationInputs('10 lakh and loan amount is 3 lakh', tech003);
  assert.strictEqual(labeled.investment, 10);
  assert.strictEqual(labeled.loan_amount, 3);

  const infra003 = schemes.find(x => x && x.id === 'INFRA-003');
  const cr = extractDeclaredCalculationInputs('ODOP CFC me 8 crore project', infra003);
  assert.strictEqual(cr.project_cost_cr, 8);

  const cases = [
    ['ODOP CFC me 8 crore project me SPV ka kitna share?', /₹6\.4 करोड़/i],
    ['ODOP CFC me 4.01 crore standard project', /₹3\.208 करोड़/i],
    ['ODOP CFC me 10 crore project ka state share aur SPV share calculate karo', /₹7 करोड़/i],
    ['MSE-CDP me 10 crore CFC general project.', /₹7 करोड़/i],
    ['MSE-CDP me 15 crore ID_NEW special project.', /₹10\.5 करोड़/i],
    ['PMEGP me 20 lakh project urban general manufacturing', /₹3 लाख/i]
  ];

  for (const [question, expected] of cases) {
    const r = await mainHandler(question, 'hi', {});
    assert.ok(r?.reply, `no reply for ${question}`);
    assert.match(String(r.reply), expected, `unexpected calculation for ${question}`);
    assert.ok(!/₹800 करोड़|800 करोड़/.test(String(r.reply)), `unit regression remains for ${question}`);
  }

  // New explicit topic should not be hijacked by a numeric-unit token.
  const handloom = await mainHandler('handloom me subsidy kitni', 'hi', {});
  assert.strictEqual(handloom.mode, 'clarification_needed');
  assert.ok((handloom.candidates || []).length >= 2);

  // Verify canonical data and deterministic calculator source remained untouched.
  const after = {
    schemes: sha256File(schemesPath),
    services: sha256File(servicesPath),
    calculator: sha256File(calculatorPath)
  };
  assert.deepStrictEqual(after, before);

  console.log('PASS | native-unit semantic inputs');
  console.log('PASS | 8 crore CFC stays 8 crore');
  console.log('PASS | infrastructure boundary calculations preserved');
  console.log('PASS | PMEGP calculation preserved');
  console.log('PASS | numeric-unit token cannot create family hijack');
  console.log('PASS | canonical data and calculator unchanged');
  console.log('SUMMARY | V18.4.1 regression guard 6/6 PASS');
}

main().catch(err => {
  console.error(err && err.stack ? err.stack : err);
  process.exitCode = 1;
});

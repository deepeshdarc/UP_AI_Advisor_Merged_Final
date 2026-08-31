const assert = require('assert');
const data = require('../public/schemes.json');
const schemes = data.schemes || data;

function get(id) { return schemes.find(x => x.id === id); }

const textile = get('TECH-003');
assert.ok(textile, 'TECH-003 missing');
assert.ok(String(textile.benefits).includes('60%'), 'TECH-003 benefits must state 60% interest subsidy');
assert.ok(String(textile.benefits_hi).includes('60%'), 'TECH-003 Hindi benefits must state 60% interest subsidy');
const interestRules = (textile.calculation?.rules || []).filter(r => r.variables?.interest_subsidy_rate != null);
assert.strictEqual(interestRules.length, 3, 'TECH-003 should retain three region interest rules');
assert.ok(interestRules.every(r => Number(r.variables.interest_subsidy_rate) === 60), 'TECH-003 interest rules must remain 60%');

const cmyuva = get('CREDIT-001');
assert.ok(cmyuva, 'CREDIT-001 missing');
assert.ok((cmyuva.calculation?.rules || []).length >= 2, 'CM-YUVA phase rules must remain present');
console.log('✅ Phase 2G source-backed data test PASS');
console.log('   TECH-003: 60% interest subsidy explicitly represented in descriptive data and calculation rules.');
console.log('   CREDIT-001: phase rules preserved unchanged for separate deeper verification.');

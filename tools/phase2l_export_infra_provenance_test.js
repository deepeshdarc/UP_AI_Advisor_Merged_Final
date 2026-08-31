const assert = require('assert');
const schemes = require('../public/schemes.json').schemes;

const navy = schemes.find(s => s.id === 'INFRA-006');
assert.ok(navy, 'INFRA-006 must exist');
assert.strictEqual(navy.source_url, 'https://epbupindia.in/Home/UPEIDS');
assert.strictEqual(navy.source_type, 'official_upepb_navy_portal');
assert.strictEqual(navy.data_status, 'VERIFIED_PARTIAL');
assert.ok(String(navy.source_verification_note).includes('70%'));
assert.ok(String(navy.source_verification_note).includes('30%'));
assert.strictEqual(navy.calculation.rules[0].variables.assistance_rate, 70);

const specific = schemes.find(s => s.id === 'INFRA-005');
assert.ok(specific, 'INFRA-005 must exist');
assert.strictEqual(specific.data_status, 'VERIFIED_PARTIAL');
assert.strictEqual(specific.status, 'Needs current-rule verification');
assert.ok(String(specific.source_verification_note).includes('40% capital grant'));
assert.ok(String(specific.source_verification_note).includes('not established'));
// Existing calculation is intentionally retained for regression safety; not reinterpreted as freshly verified.
assert.strictEqual(specific.calculation.rules[0].variables.grant_rate, 40);
assert.strictEqual(specific.calculation.rules[0].variables.max_grant_lakh, 1000);

console.log('✅ Phase 2L export-infrastructure provenance characterization: 2/2 PASS');

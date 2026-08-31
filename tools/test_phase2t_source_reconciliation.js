'use strict';
const assert = require('assert');
const data = require('../public/schemes.json');
const schemes = data.schemes || data;
const byId = new Map(schemes.map(s => [s.id, s]));

for (const id of ['MKT-010','SOCIAL-004','AWARD-003']) {
  const r = byId.get(id);
  assert.ok(r, `${id} missing`);
  assert.strictEqual(r.last_updated, '2026-08-25', `${id} missing verification date`);
  assert.ok(r.source_url && r.source_type, `${id} missing source provenance`);
}

assert.strictEqual(byId.get('MKT-010').calculation.rules[0].variables.reimb_per_fair, 10000);
assert.strictEqual(byId.get('MKT-010').calculation.rules[0].variables.max_fairs, 2);
assert.strictEqual(byId.get('SOCIAL-004').eligibility_profile.age_rule.min, null);
assert.strictEqual(byId.get('SOCIAL-004').eligibility_profile.age_rule.max, null);
assert.strictEqual(byId.get('SOCIAL-004').calculation.rules[0].variables.pension_per_month, 2000);
assert.strictEqual(byId.get('AWARD-003').calculation.rules[0].variables.prize_money, 35000);
assert.strictEqual(byId.get('AWARD-003').calculation.rules[1].variables.prize_money, 20000);

console.log('✅ Phase 2T source reconciliation: 3/3 records PASS');

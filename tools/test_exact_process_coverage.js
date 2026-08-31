'use strict';
const assert = require('assert');
const { getProcessDefinition } = require('../services/processTemplateService');
const schemes = JSON.parse(require('fs').readFileSync('public/schemes.json','utf8')).schemes;
const exactExpected = [
  'TECH-001','TECH-002','CREDIT-001','CREDIT-002','CREDIT-003','CREDIT-004',
  'INFRA-004','MKT-003','MKT-010','CAP-001','CAP-002','CAP-003','CREDIT-005','CAP-004'
];
for (const id of exactExpected) {
  const r=schemes.find(s=>s.id===id); assert(r,`${id} missing`);
  const d=getProcessDefinition(r,'hi');
  assert(d.isExact,`${id} is not exact`);
  assert(d.steps.length >= 1,`${id} has no exact steps`);
  assert(d.source,`${id} exact process has no source`);
  console.log(`PASS | ${id} | exact=${d.steps.length} | source=${d.source}`);
}
const exactCount=schemes.filter(s=>getProcessDefinition(s,'hi').isExact).length;
assert.strictEqual(exactCount, exactExpected.length, `canonical exact-process count mismatch: ${exactCount}`);
console.log(`SUMMARY | exact=${exactCount} | guided=${schemes.length-exactCount}`);

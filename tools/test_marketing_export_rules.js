const assert = require('assert');
const { calculateDynamically } = require('../services/dynamicCalculator');
const schemes = require('../public/schemes.json').schemes || [];

function get(id){ const r=schemes.find(x=>x.id===id); assert(r,`Missing ${id}`); return r; }

function testGateway(){
  const r=get('MKT-001');
  const a=calculateDynamically(r,'20ft 1 lakh','en',{});
  assert.strictEqual(Number(a.result.final_incentive),0.06);
  const b=calculateDynamically(r,'40ft 1 lakh','en',{});
  assert.strictEqual(Number(b.result.final_incentive),0.12);
  console.log('✅ MKT-001 Gateway Port: 20ft/40ft 25% cap rules PASS');
}
function testMda(){
  const r=get('MKT-003');
  const a=calculateDynamically(r,'international stall 5 lakh airfare 3 lakh','en',{});
  assert.strictEqual(Number(a.result.stall_reimb),2);
  assert.strictEqual(Number(a.result.air_reimb),1);
  const b=calculateDynamically(r,'domestic stall 2 lakh airfare 1 lakh','en',{});
  assert.strictEqual(Number(b.result.stall_reimb),0.5);
  assert.strictEqual(Number(b.result.air_reimb),0.25);
  console.log('✅ MKT-003 MDA: international/domestic component rates PASS');
}

testGateway(); testMda(); console.log('✅ Marketing/export rule characterization: 2/2 PASS');

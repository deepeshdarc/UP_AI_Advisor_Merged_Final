const assert=require('assert');
const d=require('../public/schemes.json');
const arr=d.schemes||d;
const r=arr.find(x=>x.id==='CREDIT-001');
assert.ok(r);
assert.strictEqual(Array.isArray(r.application_process), true);
assert.strictEqual(r.application_process.length,3);
assert.strictEqual(r.process_source,'https://msme1connect.up.gov.in/scheme-list/-mukhyamantri-yuva-udyami-vikas-abhiyan-yojana-%28cm-yuva%29');
console.log('✅ CM-YUVA exact process/source: 3/3 steps + official source PASS');

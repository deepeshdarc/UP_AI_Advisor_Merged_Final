'use strict';
const assert=require('assert');
const {mainHandler}=require('../services/mainHandler');
const data=require('../public/services.json');
const dir=data.services.find(s=>s?.service_subtype==='district_directory');
assert(dir && dir.districts.length===75,'75-district directory missing');
(async()=>{
  let pass=0;
  for(const d of dir.districts){
    const r=await mainHandler(`${d.name} ka ODOP product kya hai?`,'hi',{});
    // The canonical district name may differ from a public alias; output must still resolve this district.
    assert.strictEqual(r.mode,'odop_district_product',`${d.name}: mode=${r.mode}`);
    assert.strictEqual(r.district?.id,d.id,`${d.name}: wrong district ${r.district?.name}`);
    for(const p of d.odop_products) assert(String(r.reply).includes(p),`${d.name}: missing product ${p}`);
    pass++;
  }
  console.log(`✅ 75/75 district ODOP natural-language queries PASS`);
})().catch(e=>{console.error(e);process.exit(1)});

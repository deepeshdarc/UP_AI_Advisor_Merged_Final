'use strict';
const assert = require('assert');
const { getSchemeData } = require('../services/schemeData');
const { mainHandler } = require('../services/mainHandler');
const { interpret } = require('../services/universalSemanticInterpreterV2');
const { parityCheck } = require('../services/semanticCanaryGuard');

(async()=>{
  const records = await getSchemeData();
  const base = { allSchemes: records, schemes: records.filter(r => !(r.record_type === 'Service' || r._isService)), services: records.filter(r => r.record_type === 'Service' || r._isService), context:{} };
  const cases = [
    'PMEGP me 20 lakh project urban general manufacturing',
    'CM-YUVA me 8 lakh project me margin money kitni?',
    'ODOP Margin Money me 30 lakh project me subsidy?',
    'MYSY aur CM-YUVA ki tulna karo',
    'ODOP me subsidy kitni hai',
    'mukhyamantri me 10 lakh chahiye',
    'margin money kya hota hai',
    'PMEGP, MYSY aur CM-YUVA mein eligibility, subsidy, loan, documents aur process batao',
    'Mere paas ODOP product ka business hai, pehle loan, baad me CFC aur export, project requirement ₹10 crore hai',
    'ODOP CFC me 10 crore project ka state share aur SPV share calculate karo',
    'PMEGP official portal kya hai',
    'MYSY me 10 lakh manufacturing project me kitna loan',
    'MUDRA ka official portal',
    'handloom me subsidy kitni',
    'powerloom me loan ya subsidy',
    'Mujhe ₹20 lakh loan chahiye',
    'Mere paas ₹20 lakh project investment hai',
    'PMEGP me 20 lakh project hai aur mujhe 20 lakh loan chahiye',
    'ODOP + CFC + export support chahiye',
    'PMEGP vs MYSY vs CM-YUVA comparison karo'
  ];
  let pass=0;
  for (const q of cases) {
    const plan = interpret(q, records);
    const runtime = await mainHandler(q, 'hi', base);
    const p = parityCheck(plan, runtime, records);
    if (!p.ok) { console.log('FAIL |', q, JSON.stringify({plan, runtimeMode:runtime?.mode, p})); continue; }
    pass++; console.log('PASS |', q);
  }
  console.log(`SUMMARY | V18.2 canary shadow ${pass}/${cases.length} PASS`);
  assert.equal(pass, cases.length);
})().catch(e=>{ console.error(e); process.exitCode=1; });

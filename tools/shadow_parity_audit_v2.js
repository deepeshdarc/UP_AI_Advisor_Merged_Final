'use strict';
const fs = require('fs');
const { getSchemeData } = require('../services/schemeData');
const { mainHandler } = require('../services/mainHandler');
const { interpret } = require('../services/universalSemanticInterpreterV2');

function collectRuntimeIds(result, records, reply) {
  const ids = new Set();
  const add = x => { if (x && typeof x === 'string') ids.add(x); };
  add(result?.scheme?.id); add(result?.scheme?.scheme_id);
  for (const x of Array.isArray(result?.schemes) ? result.schemes : []) { add(x?.id); add(x?.scheme_id); }
  for (const x of Array.isArray(result?.candidates) ? result.candidates : []) { add(x?.id); add(x?.scheme_id); }
  const text = String(reply || '');
  for (const r of records) {
    const id = r.id || r.scheme_id;
    const names = [r.name, r.name_hi, r.short_name].filter(Boolean);
    if (names.some(n => text.toLowerCase().includes(String(n).toLowerCase()))) add(id);
  }
  return [...ids];
}

(async () => {
  const records = await getSchemeData();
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
    'powerloom me loan ya subsidy'
  ];
  const rows = [];
  let pass = 0;
  for (const q of cases) {
    const plan = interpret(q, records);
    const runtime = await mainHandler(q, 'hi', { allSchemes: records, schemes: records.filter(r => !(r.record_type === 'Service' || r._isService)), services: records.filter(r => r.record_type === 'Service' || r._isService), context: {} });
    const runtimeIds = collectRuntimeIds(runtime, records, runtime?.reply);
    const expectedIds = plan.entities.filter(e => e.type === 'scheme').map(e => e.id);
    let ok = true;
    if (plan.action === 'multi_target' || expectedIds.length > 1) ok = expectedIds.every(id => runtimeIds.includes(id));
    if (plan.action === 'comparison' && expectedIds.length >= 2) ok = expectedIds.every(id => runtimeIds.includes(id));
    if (plan.action === 'family_clarification' && expectedIds.length === 0) ok = ['clarification_needed','recommendation','info_get'].includes(runtime?.mode);
    if (plan.action === 'calculation' && expectedIds.length === 1) ok = runtimeIds.includes(expectedIds[0]) || /calculation|clarification_needed/i.test(String(runtime?.mode));
    rows.push({ question: q, pass: ok, interpreter: plan, runtime: { mode: runtime?.mode, intent: runtime?.intent, ids: runtimeIds, reply: String(runtime?.reply || '').slice(0, 500) } });
    console.log(`${ok ? 'PASS' : 'MISMATCH'} | ${q}`);
    if (ok) pass++;
  }
  const output = { version:'2.0-shadow-parity', generated_at:new Date().toISOString(), total:cases.length, pass, fail:cases.length-pass, rows };
  fs.writeFileSync('SHADOW_PARITY_V2_RESULTS.json', JSON.stringify(output, null, 2));
  console.log(`SUMMARY | Shadow parity V2 ${pass}/${cases.length} PASS | report=SHADOW_PARITY_V2_RESULTS.json`);
  process.exitCode = pass === cases.length ? 0 : 1;
})().catch(err => { console.error(err); process.exitCode = 2; });

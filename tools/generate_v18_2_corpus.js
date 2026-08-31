'use strict';
const fs = require('fs');
const { getSchemeData } = require('../services/schemeData');
(async()=>{
  const records = await getSchemeData();
  const schemes = records.filter(r => !(r.record_type === 'Service' || r._isService));
  const templates = [
    '{name} kya hai',
    '{name} ka portal kya hai',
    '{name} ka process kya hai',
    '{name} ke liye kaun eligible hai',
    '{name} me subsidy kitni hai',
    '{name} me loan kitna milta hai',
    '{name} documents kya chahiye'
  ];
  const cases=[];
  for (const r of schemes) for (const t of templates) cases.push({record:r.id, question:t.replace('{name}', r.name || r.short_name || r.id)});
  cases.push(
    {kind:'cross',question:'PMEGP, MYSY aur CM-YUVA mein eligibility, subsidy, loan, documents aur process batao'},
    {kind:'cross',question:'Mere paas ODOP product ka business hai, pehle loan, baad me CFC aur export, project requirement ₹10 crore hai'},
    {kind:'cross',question:'ODOP vs Mukhmantri'},
    {kind:'cross',question:'MYSY aur CM-YUVA ki tulna karo'},
    {kind:'cross',question:'Mere paas ₹20 lakh project investment hai'},
    {kind:'cross',question:'Mujhe ₹20 lakh loan chahiye'},
    {kind:'cross',question:'ODOP me subsidy kitni hai'}
  );
  fs.writeFileSync('V18_2_GENERATED_SEMANTIC_CORPUS.json', JSON.stringify({generated_at:new Date().toISOString(), records:records.length, total:cases.length, cases}, null, 2));
  console.log(`Generated ${cases.length} cases from ${records.length} records.`);
})().catch(e=>{console.error(e);process.exitCode=1;});

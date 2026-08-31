'use strict';
const assert = require('assert');
const { getSchemeData } = require('../services/schemeData');
const { interpret } = require('../services/universalSemanticInterpreterV2');

(async () => {
  const records = await getSchemeData();
  const cases = [
    ['named 3 schemes', 'PMEGP, MYSY aur CM-YUVA mein eligibility batao', ['CREDIT-001','CREDIT-002','CREDIT-004']],
    ['project cost is not loan', 'Mere paas ₹20 lakh project investment hai', []],
    ['loan amount is not project cost', 'Mujhe ₹20 lakh loan chahiye', []],
    ['generic ODOP is family', 'ODOP me subsidy kitni hai', []],
    ['named comparison', 'MYSY aur CM-YUVA ki tulna karo', ['CREDIT-001','CREDIT-002']],
    ['concept not scheme', 'margin money kya hota hai', []],
    ['CFC export loan tracks', 'ODOP business hai, pehle loan, baad me CFC aur export, ₹10 crore chahiye', []],
    ['exact CM-YUVA calc', 'CM-YUVA me 8 lakh project me margin money kitni?', ['CREDIT-001']],
    ['exact ODOP margin calc', 'ODOP Margin Money me 30 lakh project me subsidy?', ['CREDIT-003']],
    ['long multi-intent', 'Meri age 29 hai, general category hoon, ₹20 lakh project hai aur PMEGP, MYSY, CM-YUVA me subsidy, loan, documents aur process batao', ['CREDIT-001','CREDIT-002','CREDIT-004']],
  ];
  let pass = 0;
  for (const [name, question, ids] of cases) {
    const r = interpret(question, records);
    const got = new Set(r.entities.map(e => e.id));
    const okIds = ids.every(id => got.has(id));
    let ok = okIds;
    if (name === 'project cost is not loan') ok = ok && r.facts.projectCost === 20 && r.facts.loanRequired === null;
    if (name === 'loan amount is not project cost') ok = ok && r.facts.loanRequired === 20 && r.facts.projectCost === null;
    if (name === 'generic ODOP is family') ok = ok && r.action === 'family_clarification';
    if (name === 'concept not scheme') ok = ok && r.entities.length === 1 && r.entities[0].type === 'concept' && r.action === 'concept_definition';
    if (name === 'CFC export loan tracks') ok = ok && ['finance','cfc','export'].every(t => r.tracks.includes(t));
    if (ok) pass++; else console.error('FAIL', name, r);
    console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}`);
  }
  console.log(`SUMMARY | Universal Semantic Interpreter V2 ${pass}/${cases.length} PASS`);
  process.exitCode = pass === cases.length ? 0 : 1;
})().catch(err => { console.error(err); process.exitCode = 2; });

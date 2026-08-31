const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { interpret } = require('../services/universalSemanticInterpreter');

const root = path.resolve(__dirname, '..');
const schemes = JSON.parse(fs.readFileSync(path.join(root,'public','schemes.json'),'utf8')).schemes || [];
const services = JSON.parse(fs.readFileSync(path.join(root,'public','services.json'),'utf8')).services || [];
const records = [...schemes, ...services];

const cases = [
  ['named 3 schemes', 'PMEGP, MYSY aur CM-YUVA mein eligibility, subsidy aur loan batao', r => r.answerPlan.length === 3 && r.answerPlan.every(x => x.action === 'execute_existing_handlers')],
  ['project cost is not loan', 'mere paas ₹20 lakh project investment hai', r => r.facts.project_cost === 20 && r.facts.loan_required === null],
  ['loan amount is not project cost', 'mujhe ₹20 lakh loan chahiye', r => r.facts.loan_required === 20 && r.facts.project_cost === null],
  ['generic ODOP is ambiguous family', 'ODOP me subsidy kitni hai', r => r.ambiguities.some(x => x.type === 'family')],
  ['named comparison', 'MYSY aur CM-YUVA ki tulna karo', r => r.intents.includes('COMPARISON') && r.entities.comparison.length >= 2],
  ['concept is not scheme target', 'margin money kya hota hai', r => r.ambiguities.some(x => x.type === 'concept_not_scheme') || !r.answerPlan.some(x => /margin money/i.test(x.entityName||''))],
  ['CFC + export + loan tracks', 'ODOP business hai, pehle loan, baad mein CFC aur export chahiye, ₹10 crore requirement hai', r => r.answerPlan.length >= 2],
  ['exact CM-YUVA calculation intent', 'CM-YUVA me 8 lakh project me margin money kitni?', r => r.intents.includes('CALCULATE') && r.entities.explicit.some(x => x.id === 'CREDIT-001')],
  ['exact ODOP Margin Money calculation intent', 'ODOP Margin Money me 30 lakh project me subsidy?', r => r.intents.includes('CALCULATE') && r.entities.explicit.some(x => x.id === 'CREDIT-003')],
  ['long multi-intent', 'meri age 29 hai, general category hoon, naya food processing business shuru karna hai aur PMEGP, MYSY, CM-YUVA ki eligibility, subsidy, loan, documents aur process batao', r => r.facts.age === 29 && r.facts.category === 'general' && r.facts.business_stage === 'new' && r.answerPlan.length === 3],
];

let pass=0;
for (const [name, q, check] of cases) {
  try { const r=interpret(q,records,{}); assert.ok(check(r), JSON.stringify(r,null,2)); console.log(`PASS | ${name}`); pass++; }
  catch (e) { console.log(`FAIL | ${name} | ${e.message}`); }
}
console.log(`SUMMARY | Universal Interpreter V1 ${pass}/${cases.length} PASS`);
if (pass !== cases.length) process.exit(1);

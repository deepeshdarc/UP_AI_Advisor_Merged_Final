const fs = require('fs');
const path = require('path');
const { interpret } = require('../services/universalSemanticInterpreter');
const root = path.resolve(__dirname,'..');
const schemes = JSON.parse(fs.readFileSync(path.join(root,'public','schemes.json'),'utf8')).schemes || [];
const services = JSON.parse(fs.readFileSync(path.join(root,'public','services.json'),'utf8')).services || [];
const records = [...schemes,...services];

const cases=[];
for (const r of schemes) {
  const name = r.name || r.name_hi || r.id;
  cases.push({kind:'exact_info', question:`${name} kya hai`});
  cases.push({kind:'portal', question:`${name} ka portal kya hai`});
  cases.push({kind:'process', question:`${name} ka process kya hai`});
  cases.push({kind:'eligibility', question:`${name} mein kaun eligible hai`});
}
for (const r of schemes.slice(0, Math.min(20, schemes.length))) {
  const name = r.name || r.name_hi || r.id;
  cases.push({kind:'calculation', question:`${name} mein 10 lakh project par subsidy kitni`});
}
const summary={generated_at:new Date().toISOString(),records:records.length,total:cases.length,results:[],counts:{}};
for (const c of cases) {
  const x=interpret(c.question,records,{});
  const key=c.kind; summary.counts[key]=(summary.counts[key]||0)+1;
  summary.results.push({ ...c, explicit:x.entities.explicit.slice(0,4), intents:x.intents, facts:x.facts, ambiguities:x.ambiguities.map(a=>a.type) });
}
fs.writeFileSync(path.join(root,'UNIVERSAL_SEMANTIC_INTERPRETER_V1_AUDIT.json'),JSON.stringify(summary,null,2));
console.log(JSON.stringify({generated_at:summary.generated_at,records:summary.records,total:summary.total,counts:summary.counts},null,2));
console.log(`REPORT: ${path.join(root,'UNIVERSAL_SEMANTIC_INTERPRETER_V1_AUDIT.json')}`);

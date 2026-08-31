'use strict';
const fs=require('fs');
const path=require('path');
const ROOT=path.join(__dirname,'..');
const files=[['Scheme','public/schemes.json','schemes'],['Service','public/services.json','services']];
const required=['name','name_hi','description','eligibility','benefits','application_portal','source_url','source_verification_note','last_updated'];
function empty(v){return v==null||(typeof v==='string'&&!v.trim())||(Array.isArray(v)&&v.length===0)}
const records=[];
for(const [type,rel,collection] of files){const data=JSON.parse(fs.readFileSync(path.join(ROOT,rel),'utf8')); for(const r of (data[collection]||[])){
 const missing=required.filter(k=>empty(r[k])); const verify=[]; if(empty(r.source_verification_note))verify.push('source_verification_note');
 const calcIssue=r.calculation && (!Array.isArray(r.calculation.inputs)||!Array.isArray(r.calculation.rules)||!Array.isArray(r.calculation.outputs));
 records.push({type,id:r.id,name:r.name,missing,needs_verification:verify,calculation_schema_issue:!!calcIssue,readiness:Math.round((required.length-missing.length)*100/required.length)});
}}
const summary={generated_at:new Date().toISOString(),total_records:records.length,complete_core:records.filter(x=>x.missing.length===0&&x.needs_verification.length===0&&!x.calculation_schema_issue).length,needs_data:records.filter(x=>x.missing.length>0).length,needs_verification:records.filter(x=>x.needs_verification.length>0).length,calculation_schema_issues:records.filter(x=>x.calculation_schema_issue).length,records};
fs.writeFileSync(path.join(ROOT,'V13_DATA_COMPLETENESS_REPORT.json'),JSON.stringify(summary,null,2));
console.log(`DATA COMPLETENESS: ${summary.complete_core}/${summary.total_records} core-complete | needs_data=${summary.needs_data} | needs_verification=${summary.needs_verification} | calculation_schema_issues=${summary.calculation_schema_issues}`);
console.log(`REPORT: ${path.join(ROOT,'V13_DATA_COMPLETENESS_REPORT.json')}`);
process.exitCode=summary.calculation_schema_issues?1:0;

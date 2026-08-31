const fs = require('fs');
const path = require('path');
const ROOT = process.cwd();
const schemesPath = path.join(ROOT,'public','schemes.json');
const servicesPath = path.join(ROOT,'public','services.json');
const readJson = p => JSON.parse(fs.readFileSync(p,'utf8'));
const asArray = x => Array.isArray(x) ? x : (x && (x.schemes || x.services || Object.values(x))) || [];
const schemes = asArray(readJson(schemesPath));
const services = asArray(readJson(servicesPath));
const records = [...schemes,...services];
const runtimeFiles = [
  'services/mainHandler.js','services/queryParser.js','services/questionUnderstanding.js',
  'services/semanticPlanner.js','services/semanticIntent.js','services/multiQueryHandler.js',
  'services/dynamicResolver.js','services/recommendationHandler.js','routes/api.js','public/script-improved.js'
].map(f=>path.join(ROOT,f));
const idRe = /\b(?:TECH|CREDIT|INFRA|MKT|CAP|SOCIAL|AWARD)-\d{3}\b/g;
const findings=[];
for (const file of runtimeFiles) {
  if (!fs.existsSync(file)) { findings.push({severity:'WARN',type:'missing_runtime_file',file:path.relative(ROOT,file)}); continue; }
  const text=fs.readFileSync(file,'utf8');
  const ids=[...new Set(text.match(idRe)||[])];
  if(ids.length) findings.push({severity:'REVIEW',type:'hardcoded_scheme_ids',file:path.relative(ROOT,file),ids});
}
const names = records.map(r=>({id:r.id,name:r.name})).filter(x=>x.name);
const genericVocabulary = ['odop','msme','cfc','spv','pmegp','mudra','mysy','mukhyamantri','export','handloom','powerloom'];
const schemaIssues=[];
for(const r of records){
  const issues=[];
  if(!r.id) issues.push('missing id');
  if(!r.name) issues.push('missing name');
  if(r.record_type==='Scheme' && !r.category) issues.push('missing category');
  if(r.record_type==='Scheme' && r.calculation && !Array.isArray(r.calculation.inputs)) issues.push('calculation has no inputs array');
  if(issues.length) schemaIssues.push({id:r.id||null,name:r.name||null,issues});
}
const report={
 generated_at:new Date().toISOString(),
 root:ROOT,
 inventory:{schemes:schemes.length,services:services.length,totalRecords:records.length},
 architecture:{
  mainHandlerLines: fs.existsSync(path.join(ROOT,'services/mainHandler.js')) ? fs.readFileSync(path.join(ROOT,'services/mainHandler.js'),'utf8').split(/\r?\n/).length : null,
  queryParserLines: fs.existsSync(path.join(ROOT,'services/queryParser.js')) ? fs.readFileSync(path.join(ROOT,'services/queryParser.js'),'utf8').split(/\r?\n/).length : null,
  frontendLines: fs.existsSync(path.join(ROOT,'public/script-improved.js')) ? fs.readFileSync(path.join(ROOT,'public/script-improved.js'),'utf8').split(/\r?\n/).length : null,
 },
 findings,
 schemaIssues,
 recommendations:[
  'Create one canonical intent classifier contract; current semanticPlanner, semanticIntent, questionUnderstanding, and queryParser overlap.',
  'Separate entity resolution from action planning so multi-scheme questions can carry a set of entity IDs instead of a single entity_id.',
  'Represent concepts/services/schemes/families as explicit entity types and prevent concept records from becoming scheme targets.',
  'Represent inputs by semantic slot type (project_cost vs loan_required) before any calculator dispatch.',
  'Make answer plans declarative: entity × intent × facts, then execute existing deterministic handlers.',
  'Generate regression cases from the live registry rather than maintaining large hard-coded query lists.',
  'Add metamorphic tests for spelling/spacing/Hinglish and session continuity.',
  'Add mutation tests for rule changes so calculator tests prove they protect the rules they claim to protect.'
 ]
};
console.log(JSON.stringify(report,null,2));
const out=path.join(ROOT,'UNIVERSAL_SEMANTIC_AUDIT_V1.json');
fs.writeFileSync(out,JSON.stringify(report,null,2));
console.log(`REPORT: ${out}`);

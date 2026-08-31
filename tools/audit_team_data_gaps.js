'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const schemesRaw = JSON.parse(fs.readFileSync(path.join(root,'public','schemes.json'),'utf8'));
const schemes = Array.isArray(schemesRaw) ? schemesRaw : (schemesRaw.schemes || []);
const services = JSON.parse(fs.readFileSync(path.join(root,'public','services.json'),'utf8'));
const districts = JSON.parse(fs.readFileSync(path.join(root,'public','districts.json'),'utf8'));
const requiredSchemeFields = [
  ['go_link','Official GO / notification link'],
  ['application_portal','Official application portal'],
  ['application_process','Verified step-by-step application process'],
  ['process_source','Official source for the process'],
  ['process_verification','Process verification note/date'],
  ['source_verification_note','Field-level source verification note'],
  ['required_documents','Scheme-specific document checklist']
];
const gaps=[];
for(const s of schemes){
  for(const [field,need] of requiredSchemeFields){
    const v=s[field];
    const missing = v==null || (Array.isArray(v)&&v.length===0) || (typeof v==='string'&&v.trim()==='');
    if(missing) gaps.push({domain:'Scheme',id:s.id,name:s.name||s.scheme_name||'',field,requirement:need,reason:'Not present/verified in current local record',team_action:'Provide official source or confirm not applicable'});
  }
}
for(const d of districts.districts||[]){
  const dic=d.dic||{};
  for(const [field,need] of [['name','DIC/office name'],['address','Full postal address'],['phone','Verified phone'],['email','Verified email'],['officer','Current contact/officer designation'],['office_hours','Office hours'],['source_url','Official source URL']]){
    if(!dic[field]) gaps.push({domain:'District/DIC',id:d.id||d.code||'',name:d.name||'',field,requirement:need,reason:'No verified local value in current record',team_action:'Collect from official district/DIC source; do not guess'});
  }
}
const summary={generated_at:new Date().toISOString(),scheme_count:schemes.length,service_count:services.length,district_count:(districts.districts||[]).length,total_field_gaps:gaps.length,domains:{}};
for(const g of gaps) summary.domains[g.domain]=(summary.domains[g.domain]||0)+1;
fs.writeFileSync(path.join(root,'TEAM_DATA_GAP_MASTER_2026-08-31.csv'),
  ['Domain','ID','Name','Field','Requirement','Reason','Team Action',...gaps].slice(0,0).length?'' : '');
function csv(v){return '"'+String(v??'').replace(/"/g,'""')+'"';}
const head=['Domain','ID','Name','Field','Requirement','Reason','Team Action'];
fs.writeFileSync(path.join(root,'TEAM_DATA_GAP_MASTER_2026-08-31.csv'),[head,...gaps.map(g=>[g.domain,g.id,g.name,g.field,g.requirement,g.reason,g.team_action])].map(r=>r.map(csv).join(',')).join('\n')+'\n', 'utf8');
console.log(JSON.stringify(summary,null,2));
console.log(`Wrote ${gaps.length} team-collection field gaps`);

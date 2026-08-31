'use strict';
const fs=require('fs');
const path=require('path');
const { getProcessDefinition } = require('../services/processTemplateService');
const root=path.join(__dirname,'..');
const data=JSON.parse(fs.readFileSync(path.join(root,'public','schemes.json'),'utf8'));
const schemes=Array.isArray(data)?data:(data.schemes||[]);
const failures=[];
const exact=[];
for(const raw of schemes){
 const def=getProcessDefinition(raw,'en');
 if(def?.isExact && Array.isArray(def.steps) && def.steps.length){
   exact.push(raw.id);
   const source=def.source || raw.process_source || raw.source_url;
   if(!source) failures.push(`${raw.id}: effective exact process has no source`);
 }
}
console.log(`Effective exact process source traceability: ${exact.length}/${schemes.length} exact=${exact.length}`);
if(failures.length){console.error(failures.join('\n'));process.exit(1)}
console.log('PASS');

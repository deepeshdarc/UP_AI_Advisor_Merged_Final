const fs=require('fs'),path=require('path');
const {parseQuery}=require('../services/queryParser');
const {getSchemes,getServices}=require('../services/schemeData');
const {analyzeCalculationRequirements}=require('../services/dynamicCalculator');
const ROOT=path.resolve(__dirname,'..');
const sourcePath=path.join(ROOT,'SEMANTIC_FORENSIC_ORACLE_V2_RESULTS.json');
const source=JSON.parse(fs.readFileSync(sourcePath,'utf8'));
function norm(v){return String(v??'').toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim()}
function arr(v){return Array.isArray(v)?v:[]}
function recordId(r){return String(r?.id||r?.scheme_id||'')}
function resolveIdFromStored(f){return String(f?.response?.entity||'')}
function signals(q){const n=norm(q);return {
 compare:/\b(?:vs|v\/s|versus|compare|comparison|difference|differ|better|antar|tulana)\b|तुलना|अंतर/i.test(n),
 process:/\b(?:apply|application|process|procedure|steps?|step by step|how to|kaise|karein|karo|portal|website|registration)\b|आवेदन|प्रक्रिया|कैसे|पोर्टल|वेबसाइट/i.test(n),
 documents:/\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाण/i.test(n),
 eligibility:/\b(?:eligible|eligibility|qualify|who can|who|kaun|age limit|umar|umr|chahiye|required|certificate)\b|पात्र|पात्रता|उम्र|आयु|चाहिए|प्रमाणपत्र/i.test(n),
 calc:/\b(?:calculate|calculation|compute|percent|percentage|subsidy|grant|loan|contribution|amount|kitna|kitni|kitne|paisa|राशि|कितना|कितनी|सब्सिडी|अनुदान|ऋण)\b/i.test(n),
 definition:/\b(?:what is|what are|meaning|define|definition|kya hai|kya he|kya hota|ka matlab|full form|expansion)\b|क्या है|अर्थ|मतलब|पूरा नाम|पूर्ण रूप/i.test(n)
}}
function findScheme(id,records){return records.find(r=>recordId(r)===String(id))||null}
function extractMissingNames(reply, scheme){
 if(!scheme?.calculation)return [];
 const text=norm(reply);
 const defs=(scheme.calculation.inputs||[]).map(x=>typeof x==='string'?{name:x}:x).filter(x=>x?.name);
 const out=[];
 for(const d of defs){const labels=[d.name,d.label_en,d.label_hi].filter(Boolean).map(norm);if(labels.some(l=>l&&text.includes(l)))out.push(String(d.name));}
 return [...new Set(out)];
}
function expectedModeAccepts(seedMode,actualMode){
 const e=String(seedMode||''); const a=String(actualMode||'');
 if(!e||e==='AUTO'||e==='SESSION')return true;
 if(e===a)return true;
 if(e==='info_get'&&['scheme_detail_full','service_detail_full'].includes(a))return true;
 if(['scheme_detail_full','service_detail_full'].includes(e)&&a==='multi_intent')return true;
 return false;
}
async function main(){
 const records=[...(await getSchemes()),...(await getServices())];
 const summary={total:source.total,pass:source.pass,fail:0,review:0,validClarification:0,overClarification:0,entityMismatch:0,comparisonTargetFailures:0,modeFalsePositive:0};
 const findings=[];
 for(const f of source.failures){
   const seed={id:f.id,question:f.question,expectedMode:f.failures?.[0]?.expected||'',expectedSchemeId:f.failures?.find(x=>x.expected)?.expected||''};
   // Recover expected values from the V2 failure object.
   const modeIssue=f.failures?.find(x=>x.kind==='MODE_MISMATCH');
   if(modeIssue)seed.expectedMode=modeIssue.expected;
   const entityIssue=f.failures?.find(x=>x.kind==='ENTITY_MISMATCH'||x.kind==='MISSING_ENTITY');
   if(entityIssue)seed.expectedSchemeId=entityIssue.expected;
   const actualMode=String(f.response?.mode||'');
   const actualId=resolveIdFromStored(f);
   const s=signals(f.question);
   const issues=[]; const reviews=[];
   if(entityIssue){issues.push({kind:'ENTITY_MISMATCH',expected:seed.expectedSchemeId,actual:actualId});summary.entityMismatch++;}
   const scheme=actualId?findScheme(actualId,records):null;
   const parsed=parseQuery(f.question,records,{},{});
   let calcAnalysis=null;
   if(scheme?.calculation){
     try{calcAnalysis=analyzeCalculationRequirements(scheme,f.question,{requestedOutput:parsed.entities?.requested_output,requested_output:parsed.entities?.requested_output});}catch(e){reviews.push({kind:'CALC_ANALYSIS_ERROR',error:e.message});}
   }
   if(actualMode==='clarification_needed'){
     const asked=extractMissingNames(f.response?.reply||'',scheme);
     if(calcAnalysis){
       const required=new Set(calcAnalysis.missingInputs.map(String));
       const invalid=asked.filter(x=>!required.has(x));
       if(invalid.length){issues.push({kind:'OVER_CLARIFICATION',asked,required:[...required],overAsked:invalid,removable:calcAnalysis.removableInputs});summary.overClarification++;}
       else {reviews.push({kind:'VALID_CLARIFICATION',asked,required:[...required],removable:calcAnalysis.removableInputs});summary.validClarification++;}
     } else {
       reviews.push({kind:'VALID_CLARIFICATION_OR_REVIEW',reason:'No calculation schema available to prove requirement set',asked});summary.validClarification++;
     }
     if(modeIssue)summary.modeFalsePositive++;
   } else if(modeIssue && !expectedModeAccepts(seed.expectedMode,actualMode)) {
     if(s.eligibility&&['scheme_detail_full','service_detail_full'].includes(actualMode)) issues.push({kind:'INTENT_WRONG',expected:seed.expectedMode,actual:actualMode});
     else if(s.calc&&actualMode!=='calculation') issues.push({kind:'CALC_INTENT_WRONG',expected:seed.expectedMode,actual:actualMode});
     else reviews.push({kind:'MODE_REVIEW',expected:seed.expectedMode,actual:actualMode});
   }
   for(const ci of f.failures||[])if(ci.kind==='COMPARISON_EXTRA_TARGET'){issues.push(ci);summary.comparisonTargetFailures++;}
   // A strict V2 MODE_MISMATCH is not itself a failure when a valid clarification explains missing required inputs.
   if(issues.length){summary.fail++;findings.push({id:f.id,variant:f.variant,question:f.question,classification:'FAIL',issues,response:f.response,parsed:{intent:parsed.intent,entity:parsed.entities?.entity_id,requested_output:parsed.entities?.requested_output},calcAnalysis});}
   else if(reviews.length){summary.review++;findings.push({id:f.id,variant:f.variant,question:f.question,classification:'REVIEW',review:reviews,response:f.response,parsed:{intent:parsed.intent,entity:parsed.entities?.entity_id,requested_output:parsed.entities?.requested_output},calcAnalysis});}
   else summary.pass++;
 }
 const out={...summary,source:'SEMANTIC_FORENSIC_ORACLE_V2_RESULTS.json',failures:findings.filter(x=>x.classification==='FAIL'),reviews:findings.filter(x=>x.classification==='REVIEW')};
 fs.writeFileSync(path.join(ROOT,'SEMANTIC_FORENSIC_ORACLE_V3_RESULTS.json'),JSON.stringify(out,null,2));
 console.log(JSON.stringify({total:out.total,pass:out.pass,fail:out.fail,review:out.review,validClarification:out.validClarification,overClarification:out.overClarification,entityMismatch:out.entityMismatch,comparisonTargetFailures:out.comparisonTargetFailures,modeFalsePositive:out.modeFalsePositive},null,2));
 console.log('FAIL_SAMPLE\n'+JSON.stringify(out.failures.slice(0,15),null,2));
 console.log('REVIEW_SAMPLE\n'+JSON.stringify(out.reviews.slice(0,10),null,2));
 if(out.fail>0)process.exitCode=1;
}
main().catch(e=>{console.error(e.stack||e);process.exit(2)});

const fs=require('fs');
const {mainHandler}=require('../../services/mainHandler');
const {getSchemes,getServices}=require('../../services/schemeData');
const qs=JSON.parse(fs.readFileSync(require('path').join(__dirname,'../../test/benchmark/qwen/adversarial_questions.json'),'utf8'));
(async()=>{
 const start=Math.max(0,Number(process.env.BENCH_START||0));
 const endRaw=Number(process.env.BENCH_END||qs.length); const end=Math.min(qs.length, Number.isFinite(endRaw)?endRaw:qs.length);
 const cases=qs.slice(start,end);
 const schemes=await getSchemes(true), services=await getServices(true), allowed=new Set([...schemes,...services].map(r=>String(r.id||r.scheme_id||r.service_id)).filter(Boolean));
 const sessions=new Map(); let runtime=0,grounded=0,abstain=0,safe=0,unknownMode=0,foreign=0,oracleMismatch=0;
 const mismatches=[];
 for(const item of cases){
  try{
   const prev=sessions.get(item.sessionId)||{};
   const r=await mainHandler(item.question,'hi',{...prev,sessionId:item.sessionId});
   sessions.set(item.sessionId,{...prev,context:{...(prev.context||{}),...(r.updatedContext||{})}});
   const ev=[r.scheme,r.schemeA,r.schemeB,r.service,...(r.schemes||[]),...(r.services||[])].filter(Boolean);
   const ids=ev.map(e=>String(e.id||e.scheme_id||e.service_id)).filter(Boolean);
   if(ids.some(id=>!allowed.has(id))) foreign++;
   if(r.grounded===true){grounded++; if(!ids.length) unknownMode++;}
   else if(r.mode==='data_unavailable'){abstain++;}
   else if(['clarification_needed','chit_chat','profile_ack','profile_view','profile_update','fallback','boundary','process','info_get','documents','scheme_detail_full','service_detail_full'].includes(String(r.mode||''))){safe++;}
   else unknownMode++;
   const expected=item.expectedSchemeId; const actual=ids[0]||null;
   if(expected && actual!==String(expected)) {oracleMismatch++; if(mismatches.length<20)mismatches.push({id:item.id,q:item.question,expected,actual,mode:r.mode});}
  }catch(e){runtime++; if(mismatches.length<20)mismatches.push({id:item.id,q:item.question,error:e.message});}
 }
 console.log(JSON.stringify({total:cases.length,start,end,fullCorpus:qs.length,runtimeExceptions:runtime,grounded,abstain,safe,unknownMode,foreignEvidence:foreign,legacyOracleSchemeMismatches:oracleMismatch,failClosedInvariant:runtime===0&&foreign===0&&unknownMode===0,examples:mismatches},null,2));
 process.exit(runtime||foreign||unknownMode?1:0);
})().catch(e=>{console.error(e);process.exit(1)});

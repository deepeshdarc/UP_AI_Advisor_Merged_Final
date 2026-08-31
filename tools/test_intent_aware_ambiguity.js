const assert = require('assert');
const { parseQuery } = require('../services/queryParser');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes, getServices } = require('../services/schemeData');
function ids(r){ return (r?.entities?.ambiguous_candidate_records||[]).map(x=>String(x.id)); }
async function context(records){ return {userProfile:{},activeEntity:null,allSchemes:records,schemes:records.filter(r=>!(r._isService||r.record_type==='Service')),services:records.filter(r=>r._isService||r.record_type==='Service'),context:{}}; }
(async()=>{
 const records=[...(await getSchemes()),...(await getServices())];
 // Parser-level candidate ordering checks.
 const parserCases=[
  ['Mukhyamantri loan', 'mukhyamantri me 10 lakh chahiye', 'CREDIT-001'],
  ['ODOP marketing', 'ODOP marketing help chahiye', 'MKT-003'],
  ['ODOP training', 'ODOP training scheme kya hai', 'CAP-002']
 ];
 let pass=0;
 for(const [label,q,topId] of parserCases){
  const r=parseQuery(q,records,{},{});
  const got=ids(r);
  assert.strictEqual(String(got[0]), topId, `expected recommended-first=${topId}; got=${got.join(',')}`);
  assert.strictEqual(String(r.intent),'AMBIGUOUS_SCHEME_MATCH');
  console.log('PASS |',label,'|',q,'| recommended-first=',got[0]); pass++;
 }
 const solar=parseQuery('mukhyamantri solar subsidy chahiye',records,{},{});
 assert.strictEqual(String(solar.entities?.entity_id),'TECH-008','distinctive solar Mukhyamantri identity should resolve exactly');
 assert.strictEqual(String(solar.intent),'CHECK_ELIGIBILITY');
 console.log('PASS | Mukhyamantri solar exact identity | entity=TECH-008 | intent=',solar.intent); pass++;
 // Exact identities remain exact and are not incorrectly broadened.
 for(const [label,q,id] of [
   ['PMEGP exact','PMEGP official portal kya hai','CREDIT-004'],
   ['ODOP CFC exact','ODOP CFC kaise milega','INFRA-003'],
   ['ODOP Margin exact','ODOP Margin Money me 30 lakh project me subsidy','CREDIT-003']
 ]){
   const r=parseQuery(q,records,{},{});
   assert.strictEqual(String(r.entities?.entity_id),id, `${label} entity mismatch`);
   console.log('PASS |',label,'|',q,'| entity=',id); pass++;
 }
 // Comparison remains a comparison clarification/execution path.
 const cmp=parseQuery('MYSY aur CM-YUVA ki tulna karo',records,{},{});
 assert.ok(/COMPARE_SCHEMES|AMBIGUOUS_COMPARISON_TARGET|AMBIGUOUS_SCHEME_MATCH/.test(String(cmp.intent)), `comparison clarification path lost: ${cmp.intent}`);
 console.log('PASS | comparison cue preserved | MYSY aur CM-YUVA ki tulna karo | intent=',cmp.intent); pass++;
 // Generic financial query must not be hijacked into a named family.
 const generic=parseQuery('10 lakh ka loan chahiye',records,{},{});
 assert.ok(['AMBIGUOUS_SCHEME_MATCH','RECOMMEND_SCHEME','CHECK_ELIGIBILITY','INFO_GET'].includes(String(generic.intent)));
 const genericIds=ids(generic);
 assert.ok(genericIds.every(id=>['CREDIT-001','CREDIT-002','CREDIT-004','CREDIT-005'].includes(id)),`generic loan injected unrelated family: ${genericIds.join(',')}`);
 console.log('PASS | generic loan safely stays within relevant financial candidates |',genericIds.join(', ')); pass++;
 // Live handler should surface a recommendation flag in ambiguous clarification.
 const live=await mainHandler('mukhyamantri me 10 lakh chahiye','hi',await context(records));
 assert.strictEqual(live.mode,'clarification_needed');
 assert.strictEqual(String(live.candidates?.[0]?.id),'CREDIT-001');
 assert.strictEqual(live.candidates?.[0]?.recommended,true);
 assert.ok(/सबसे प्रासंगिक|choose|चुनें/i.test(String(live.reply)));
 console.log('PASS | live clarification recommendation |',live.candidates?.slice(0,3).map(x=>x.id+ (x.recommended?'*':'' )).join(', ')); pass++;
 console.log(`SUMMARY | intent-aware ambiguity ${pass}/10 PASS`);
})().catch(e=>{console.error('FAIL',e.stack||e);process.exitCode=1});

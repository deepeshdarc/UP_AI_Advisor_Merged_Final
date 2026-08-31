const assert=require('assert');
const {mainHandler}=require('../services/mainHandler');
const {getSchemeData}=require('../services/schemeData');
function ctx(){return {context:{userProfile:{},activeEntity:null,pendingClarification:null}}}
(async()=>{await getSchemeData();let pass=0,total=0;async function t(n,f){total++;try{await f();console.log('PASS | '+n);pass++;}catch(e){console.log('FAIL | '+n+' | '+e.message)}}
await t('ODOP generic subsidy clarifies first',async()=>{const r=await mainHandler('ODOP me subsidy kitni hai','hi',ctx());assert.strictEqual(r.mode,'clarification_needed');assert.ok((r.candidates||[]).length>1||/ODOP/i.test(r.reply));});
await t('Mukhyamantri financial request clarifies',async()=>{const r=await mainHandler('mukhyamantri me 10 lakh chahiye','hi',ctx());assert.strictEqual(r.mode,'clarification_needed');assert.ok((r.candidates||[]).length>1);});
await t('CM-YUVA exact eligibility',async()=>{const r=await mainHandler('CM-YUVA me 45 saal eligible hai','hi',ctx());assert.strictEqual(r.mode,'eligibility_check');assert.strictEqual(r.scheme?.id,'CREDIT-001');});
await t('age-only recommendation',async()=>{const r=await mainHandler('मैं 10 साल का हूँ, मेरे लिए कौन सी योजना है?','hi',{});assert.strictEqual(r.mode,'no_recommendation');});
await t('multi-intent recommendation',async()=>{const r=await mainHandler('Main 29 saal ka hoon aur mujhe training + loan + marketing support chahiye. Mere business ke liye pehle kaunsi scheme dekhu?','hi',{});assert.strictEqual(r.mode,'recommendation');});
await t('MUDRA follow-up',async()=>{const c=ctx();const a=await mainHandler('MUDRA','hi',c);c.context={...(a.updatedContext||c.context)};const r=await mainHandler('और subsidy कितनी मिलेगी?','hi',c);assert.strictEqual(r.scheme?.id,'CREDIT-005');});
await t('existing PMEGP unit eligibility',async()=>{const r=await mainHandler('Main already ek MSME chala raha hoon, ab 40 lakh ka expansion karna hai. Nayi unit nahi hai. PMEGP me eligible hoon ya nahi? Agar nahi to alternative government schemes batao.','hi',{});assert.strictEqual(r.mode,'eligibility_check');assert.strictEqual(r.scheme?.id,'CREDIT-004');});
console.log(`SUMMARY | V16.3.2 safe guard ${pass}/${total} PASS`);process.exitCode=pass===total?0:1})().catch(e=>{console.error(e);process.exit(2)})

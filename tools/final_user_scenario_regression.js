const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
async function run(){
  const results=[];
  const check=async(name,fn)=>{try{const r=await fn(); results.push({name,ok:true,mode:r?.mode}); console.log('PASS',name); return r;}catch(e){results.push({name,ok:false,error:e.message}); console.error('FAIL',name,e.message);}};
  await check('district application routing', async()=>{const r=await mainHandler('Varanasi me ODOP ke liye kahan apply karu?','hi',{}); assert.equal(r.mode,'district_application_guidance'); assert.match(r.reply,/District Industries Center, Varanasi|DIC/); assert.match(r.reply,/0542-2372125/); return r;});
  await check('advisor bundle textile 8 lakh', async()=>{const r=await mainHandler('Mujhe Varanasi me textile business start karna hai, 8 lakh investment hai. Mere liye best schemes, documents, subsidy aur kahan apply karna hai batao.','hi',{}); assert.equal(r.mode,'recommendation'); assert.match(r.reply,/Prime Minister's Employment Generation Programme|PMEGP/); assert.match(r.reply,/DIC: District Industries Center, Varanasi/); assert.match(r.reply,/Aadhaar Card/); return r;});
  await check('msme initial missing investment', async()=>{const ctx={}; const r=await mainHandler('Meri company ka turnover 100 crore hai, main kis category me aata hu?','hi',ctx); assert.match(r.reply,/investment/i); ctx.context={...(ctx.context||{}),...(r.updatedContext||{})}; return r;});
  await check('msme followup 20 crore', async()=>{const ctx={}; const a=await mainHandler('Meri company ka turnover 100 crore hai, main kis category me aata hu?','hi',ctx); ctx.context={...(ctx.context||{}),...(a.updatedContext||{})}; const r=await mainHandler('Investment 20 crore hai.','hi',ctx); assert.match(r.reply,/Small Enterprise/i); return r;});
  await check('msme followup 30 crore', async()=>{const ctx={}; const a=await mainHandler('Meri company ka turnover 100 crore hai, main kis category me aata hu?','hi',ctx); ctx.context={...(ctx.context||{}),...(a.updatedContext||{})}; const b=await mainHandler('Investment 20 crore hai.','hi',ctx); ctx.context={...(ctx.context||{}),...(b.updatedContext||{})}; const r=await mainHandler('Nahi investment 30 crore hai.','hi',ctx); assert.match(r.reply,/Medium Enterprise/i); return r;});
  await check('msme 100+20 direct', async()=>{const r=await mainHandler('Mera turnover 100 crore aur investment 20 crore hai, MSME category kya hai?','hi',{}); assert.match(r.reply,/Small Enterprise/); return r;});
  await check('msme 100+30 direct', async()=>{const r=await mainHandler('Mera turnover 100 crore aur investment 30 crore hai, MSME category kya hai?','hi',{}); assert.match(r.reply,/Medium Enterprise/); return r;});
  await check('MYSY GO specific resource', async()=>{const r=await mainHandler('MYSY ka GO dikhao','hi',{}); assert.equal(r.mode,'official_resource'); assert.match(r.reply,/Mukhyamantri Yuva Swarojgar Yojana Government Order/); assert.match(r.reply,/msme1connect\.up\.gov\.in\/scheme-list\/mukhyamantri-yuva-swarojgar-yojana/); return r;});
  await check('Agra ODOP products', async()=>{const r=await mainHandler('Agra ka ODOP product kya hai?','hi',{}); assert.equal(r.mode,'odop_district_product'); assert.match(r.reply,/Stone\/Marble Engraving Handicrafts/); assert.match(r.reply,/Petha Industry/); return r;});
  console.log(JSON.stringify({total:results.length,passed:results.filter(x=>x.ok).length,failed:results.filter(x=>!x.ok).length,results},null,2));
  if(results.some(x=>!x.ok)) process.exit(1);
}
run().catch(e=>{console.error(e);process.exit(1)});

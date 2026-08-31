'use strict';
const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const cases = [
  ['DIC-VNS', 'Varanasi ka DIC address kya hai?', r => r.mode === 'dic_info' && /Lahartara/i.test(r.reply) && /2372125/.test(r.reply)],
  ['DIC-GHA', 'Ghazipur DIC office kaha hai?', r => r.mode === 'dic_info' && /233001/.test(r.reply) && /0548-2221210/.test(r.reply)],
  ['DIC-CHA', 'Chandauli ka DIC address aur phone?', r => r.mode === 'dic_info' && /232104/.test(r.reply) && /05412-262820/.test(r.reply)],
  ['PMEGP-CLARIFY', 'PMEGP me 20 lakh project hai subsidy kitni hogi?', r => r.mode === 'clarification_needed' && /स्थान|urban|rural/.test(r.reply) && /श्रेणी|general|special/.test(r.reply)],
  ['MUDRA', 'MUDRA me maximum loan kitna hai?', r => /20/.test(r.reply) && /ऋण|loan/i.test(r.reply)],
  ['TRAINING', 'ODOP Training and Toolkit scheme kya hai?', r => /₹?200/.test(r.reply) && /10/.test(r.reply)],
  ['CFC', 'ODOP CFC me 10 crore project ka state share', r => r.mode === 'calculation' && /राज्य/.test(r.reply)],
  ['GO', 'PMEGP ka official GO kya hai?', r => /आधिकारिक स्रोत|GO|Official source/i.test(r.reply) && /msme1connect|kviconline/i.test(r.reply)],
  ['COMPARE', 'CM-YUVA vs MYSY compare karo', r => String(r.mode).toLowerCase().includes('compar') || r.intent === 'COMPARE_SCHEMES' || r.intent === 'AMBIGUOUS_COMPARISON_TARGET'],
  ['GENERIC', 'mujhe 10 lakh ka loan chahiye', r => !!r.reply && r.intent !== 'ERROR'],
];
(async()=>{let pass=0; for(const [id,q,check] of cases){ try { const r=await mainHandler(q,'hi',{sessionId:`final-${id}`}); assert.ok(check(r)); pass++; console.log(`PASS | ${id} | ${q} | mode=${r.mode} intent=${r.intent||''}`); } catch(e){ console.log(`FAIL | ${id} | ${q} | ${e.message}`); } } console.log(`FINAL_DIRECT_SMOKE ${pass}/${cases.length}`); process.exit(pass===cases.length?0:1); })();

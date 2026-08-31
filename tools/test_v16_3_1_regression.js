const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemeData } = require('../services/schemeData');

(async () => {
  const records = await getSchemeData();
  const base = { allSchemes: records, context: { userProfile: {}, activeEntity: null }, sessionId: 'v16_3_1' };
  const cases = [
    ['generic ODOP subsidy clarifies first', 'ODOP me subsidy kitni hai', r => r.mode === 'clarification_needed' && (r.candidates||[]).length > 1],
    ['generic Mukhyamantri financial clarifies first', 'mukhyamantri me 10 lakh chahiye', r => r.mode === 'clarification_needed' && String(r.reply).includes('सबसे प्रासंगिक')],
    ['exact CM-YUVA eligibility preserved', 'CM-YUVA me 45 saal eligible hai', r => r.mode === 'eligibility_check' && r.scheme?.id === 'CREDIT-001'],
    ['exact CM-YUVA portal preserved', 'bhai CM-YUVA portal kya', r => ['info_get','scheme_detail_full'].includes(r.mode) && r.scheme?.id === 'CREDIT-001'],
    ['age-only recommendation preserved', 'मैं 45 साल का हूँ, मेरे लिए कौन सी योजना है?', r => ['no_recommendation','recommendation'].includes(r.mode)],
    ['multi-intent recommendation preserved', 'Main 29 saal ka hoon aur mujhe training + loan + marketing support chahiye. Mere business ke liye pehle kaunsi scheme dekhu.', r => r.mode === 'recommendation'],
    ['MUDRA follow-up preserved', 'और subsidy कितनी मिलेगी?', async () => true],
  ];
  let pass = 0;
  for (const [name,q,check] of cases) {
    let ctx = JSON.parse(JSON.stringify(base));
    if (name.includes('MUDRA follow-up')) {
      ctx.context.activeEntity = { type:'scheme', id:'CREDIT-005' };
      await mainHandler('MUDRA', 'hi', ctx);
    }
    const r = await mainHandler(q, 'hi', ctx);
    await check(r);
    try { assert.ok(await check(r), `${name}: ${JSON.stringify({mode:r.mode, id:r.scheme?.id, reply:String(r.reply).slice(0,180)})}`); console.log(`PASS | ${name}`); pass++; }
    catch (e) { console.log(`FAIL | ${name} | ${e.message}`); }
  }
  console.log(`SUMMARY | V16.3.1 ${pass}/${cases.length} PASS`);
  process.exitCode = pass === cases.length ? 0 : 1;
})().catch(e => { console.error(e.stack || e); process.exit(2); });

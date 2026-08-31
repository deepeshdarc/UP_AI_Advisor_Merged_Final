const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes } = require('../services/schemeData');

function norm(v) { return String(v || '').toLowerCase().normalize('NFKC').replace(/[_–—-]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function recId(r) { return String(r?.id || r?.scheme_id || ''); }
function recName(r) { return r?.name || r?.name_hi || r?.scheme_name || r?.title || recId(r); }

function pickRecordByToken(schemes, token) {
  const t = norm(token);
  return schemes.find(r => {
    const vals = [r.id, r.name, r.name_hi, r.short_name].filter(Boolean).map(norm);
    return vals.some(v => v === t || v.includes(t));
  });
}

function assertContainsAll(text, needles, label) {
  const s = norm(text);
  for (const n of needles) assert.ok(s.includes(norm(n)), `${label}: missing ${n}`);
}

async function run() {
  const schemes = await getSchemes();
  assert.ok(Array.isArray(schemes) && schemes.length >= 10, 'scheme registry unavailable');

  const pmegp = pickRecordByToken(schemes, 'pmegp');
  const mysy = pickRecordByToken(schemes, 'mysy');
  const cmyuva = pickRecordByToken(schemes, 'cm-yuva') || schemes.find(r => /yuva/i.test(String(r.name || '')) && /udyami/i.test(String(r.name || '')));
  assert.ok(pmegp && mysy && cmyuva, 'expected canonical financial schemes not found in registry');

  const q1 = `Main UP mein ek naya food-processing business shuru karna chahta hoon. Meri umr 29 saal hai, main general category se hoon aur mere paas lagbhag ₹20 lakh project investment hai. Main ${recName(pmegp)}, ${recName(mysy)} aur ${recName(cmyuva)} mein eligibility, subsidy/margin money, bank loan, documents aur apply process compare nahi, alag-alag batana chahta hoon.`;
  const r1 = await mainHandler(q1, 'hi', {});
  assert.strictEqual(r1.mode, 'multi_scheme', 'explicit named multi-scheme request must orchestrate independently');
  assert.ok(Array.isArray(r1.schemes) && r1.schemes.length >= 3, 'multi-scheme result must contain at least 3 scheme records');
  assertContainsAll(r1.schemes.map(s => s.name).join(' '), [recName(pmegp), recName(mysy), recName(cmyuva)], 'multi-scheme registry binding');
  assert.ok(/20|₹20|लाख/.test(r1.reply), 'original budget should survive into the multi-scheme answer');
  console.log('PASS | explicit multi-scheme long query');

  const q2 = 'Mere paas ODOP product ka business hai aur main pehle loan lena chahta hoon, baad mein CFC banana aur export bhi karna chahta hoon. Meri project requirement lagbhag ₹10 crore hai. Mujhe relevant schemes aur priority sequence batao.';
  const r2 = await mainHandler(q2, 'hi', {});
  assert.ok(['multi_track_recommendation', 'recommendation'].includes(r2.mode), 'multi-track request should enter recommendation orchestration');
  assert.ok(Array.isArray(r2.schemes) && r2.schemes.length >= 2, 'multi-track recommendation should return multiple schemes');
  const reply2 = norm(r2.reply);
  assert.ok(/cfc|cluster|common facility/.test(reply2) || r2.schemes.some(s => /cfc|cluster|facility/i.test(String(s.name || ''))), 'CFC need should have a relevant candidate');
  assert.ok(/export|niryat|निर्यात/.test(reply2) || r2.schemes.some(s => /export|niryat/i.test(String(s.name || ''))), 'export need should have a relevant candidate');
  console.log('PASS | multi-track loan + CFC + export');

  const exact = await mainHandler(`${recName(cmyuva)} me 8 lakh project me margin money kitni?`, 'hi', {});
  assert.notStrictEqual(exact.mode, 'multi_scheme', 'single exact scheme must remain on legacy pipeline');
  assert.strictEqual(String(exact.scheme?.id || exact.scheme?.scheme_id), recId(cmyuva), 'single exact calculation target drifted');
  console.log('PASS | single exact scheme remains legacy');

  const comparison = await mainHandler(`${recName(mysy)} aur ${recName(cmyuva)} ki tulna karo`, 'hi', {});
  assert.ok(comparison && /vs|तुलना|comparison/i.test(String(comparison.reply || '')) || Array.isArray(comparison?.schemes), 'comparison must remain on comparison pipeline');
  console.log('PASS | comparison remains comparison pipeline');

  const generic = await mainHandler('loan chahiye 10 lakh', 'hi', {});
  assert.ok(generic, 'generic loan query should return a result');
  assert.ok(!['multi_scheme'].includes(generic.mode), 'generic loan query must not be forced into explicit multi-scheme orchestration');
  console.log('PASS | generic financial query not over-orchestrated');

  console.log('SUMMARY | V17.1 multi-scheme orchestration 5/5 PASS');
}

run().catch(err => { console.error(err); process.exit(1); });

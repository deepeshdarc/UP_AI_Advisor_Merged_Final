const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

async function run(q) { return mainHandler(q, 'hi', {}); }

(async () => {
  const cases = [];
  const check = async (name, q, fn) => {
    const r = await run(q);
    try { await fn(r); cases.push({name, ok:true}); console.log('PASS |', name); }
    catch (e) { cases.push({name, ok:false, error:e.message}); console.log('FAIL |', name, '|', e.message); }
  };

  await check('three named schemes become multi-scheme',
    'Main UP mein ek naya food-processing business shuru karna chahta hoon. Meri umr 29 saal hai, main general category se hoon aur mere paas lagbhag ₹20 lakh project investment hai. Main PMEGP, MYSY aur CM-YUVA mein kaun-kaun si eligibility hai, kis mein kitni subsidy/margin money mil sakti hai, kitna bank loan ban sakta hai, kaun-se documents chahiye aur apply kahan karna hoga.',
    r => { assert.strictEqual(r.mode, 'multi_scheme'); assert.ok(Array.isArray(r.schemes) && r.schemes.length >= 3); const ids=r.schemes.map(x=>x.id); assert.ok(ids.includes('CREDIT-001')); assert.ok(ids.includes('CREDIT-002')); assert.ok(ids.includes('CREDIT-004')); assert.ok(/CM-YUVA|मुख्यमंत्री युवा उद्यमी/i.test(r.reply)); });

  await check('ODOP loan CFC export becomes multi-track',
    'Mere paas ODOP product ka business hai aur main pehle loan lena chahta hoon, baad mein CFC banana aur export bhi karna chahta hoon. Meri project requirement lagbhag ₹10 crore hai. Mujhe batayein kaun-kaun si schemes relevant hongi, kis scheme se kya benefit milega, aur kis kram mein apply karna behtar hoga.',
    r => { assert.strictEqual(r.mode, 'recommendation'); assert.ok(r.multiTrack); assert.ok(/वित्त\/लोन|CFC\/क्लस्टर|निर्यात/.test(r.reply)); });

  await check('comparison remains protected', 'MYSY aur CM-YUVA ki tulna karo', r => assert.ok(/vs|vs\s/i.test(r.reply) || r.component === 'ComparisonTable' || r.mode === 'comparison'));
  await check('single exact scheme unchanged', 'CM-YUVA me 8 lakh project me margin money kitni?', r => { assert.notStrictEqual(r.mode, 'multi_scheme'); assert.ok(r.scheme?.id === 'CREDIT-001' || r.mode === 'clarification_needed'); });
  await check('single exact ODOP calculation unchanged', 'ODOP Margin Money me 30 lakh project me subsidy?', r => { assert.notStrictEqual(r.mode, 'multi_scheme'); assert.ok(r.scheme?.id === 'CREDIT-003' || /subsidy|सब्सिडी/i.test(r.reply)); });
  await check('concept margin money is not a scheme target', 'PMEGP aur MYSY mein margin money ka kya difference hai', r => { assert.notStrictEqual(r.mode, 'multi_scheme'); });

  const fail = cases.filter(x=>!x.ok);
  console.log(JSON.stringify({total:cases.length, pass:cases.length-fail.length, fail:fail.length, failures:fail}, null, 2));
  process.exit(fail.length ? 1 : 0);
})();

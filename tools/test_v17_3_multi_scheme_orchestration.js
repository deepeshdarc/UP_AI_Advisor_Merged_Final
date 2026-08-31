const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { mentionedSchemes, annotateProjectVsLoanSemantics } = require('../services/multiSchemeOrchestrator');
const { getSchemes, getServices } = require('../services/schemeData');

async function main() {
  const all = [...await getSchemes(), ...await getServices()];
  const q1 = 'Main UP mein ek naya food-processing business shuru karna chahta hoon. Meri umr 29 saal hai, main general category se hoon aur mere paas lagbhag ₹20 lakh project investment hai. Main PMEGP, MYSY aur CM-YUVA mein kaun-kaun si eligibility hai, kis mein kitni subsidy/margin money mil sakti hai, kitna bank loan ban sakta hai, kaun-se documents chahiye aur apply kahan karna hoga.';
  const semProject = annotateProjectVsLoanSemantics('Mere paas ₹20 lakh project investment hai', {entities:{}});
  assert.strictEqual(semProject.entities.project_cost, 20);
  assert.strictEqual(semProject.entities.loan_amount, undefined);
  const semLoan = annotateProjectVsLoanSemantics('Mujhe ₹20 lakh loan chahiye', {entities:{}});
  assert.strictEqual(semLoan.entities.loan_amount, 20);
  assert.strictEqual(semLoan.entities.project_cost, undefined);
  console.log('PASS | project investment and loan amount remain distinct semantic slots');
  const mentioned = mentionedSchemes(q1, all).map(x => x.record.id).sort();
  assert.deepStrictEqual(mentioned, ['CREDIT-001','CREDIT-002','CREDIT-004'].sort());
  assert.ok(!mentioned.includes('CREDIT-003'));
  console.log('PASS | explicit scheme set excludes concept-linked ODOP margin money');

  const result1 = await mainHandler(q1, 'hi', {});
  assert.strictEqual(result1.mode, 'multi_scheme');
  assert.ok(Array.isArray(result1.schemes) && result1.schemes.length >= 3);
  const ids = result1.schemes.map(r => String(r.id || r.scheme_id));
  for (const id of ['CREDIT-001','CREDIT-002','CREDIT-004']) assert.ok(ids.includes(id));
  assert.ok(/PMEGP|MYSY|CM-YUVA|मुख्यमंत्री/i.test(result1.reply));
  assert.ok(/मांगी गई जानकारी का सार/.test(result1.reply));
  console.log('PASS | long three-scheme request remains multi-scheme and consolidated');

  const q2 = 'Mere paas ODOP product ka business hai aur main pehle loan lena chahta hoon, baad mein CFC banana aur export bhi karna chahta hoon. Meri project requirement lagbhag ₹10 crore hai. Mujhe batayein kaun-kaun si schemes relevant hongi, kis scheme se kya benefit milega, aur kis kram mein apply karna behtar hoga.';
  const result2 = await mainHandler(q2, 'hi', {});
  assert.strictEqual(result2.mode, 'recommendation');
  assert.strictEqual(result2.multiTrack, true);
  assert.ok(/वित्त\/लोन|CFC\/क्लस्टर|निर्यात/.test(result2.reply));
  console.log('PASS | ODOP ₹10 crore query remains multi-track and ordered');

  const q3 = 'MYSY aur CM-YUVA ki tulna karo';
  const result3 = await mainHandler(q3, 'hi', {});
  assert.ok(result3.component === 'ComparisonTable' || result3.mode === 'comparison' || /CM-YUVA.*MYSY|MYSY.*CM-YUVA/i.test(result3.reply));
  console.log('PASS | comparison remains protected');

  const q4 = 'CM-YUVA me 8 lakh project me margin money kitni?';
  const result4 = await mainHandler(q4, 'hi', {});
  assert.notStrictEqual(result4.mode, 'multi_scheme');
  assert.ok(/0\.8|0,8|0\.80/.test(String(result4.reply)) || result4.calculation?.margin_money === 0.8);
  console.log('PASS | exact CM-YUVA calculation remains intact');

  console.log(JSON.stringify({total:5, pass:5, fail:0}, null, 2));
}

main().catch(err => { console.error('FAIL | V17.3 orchestration audit |', err.stack || err.message); process.exit(1); });

const assert = require('assert');
const { handleUserQuery } = require('../services/mainHandler');

(async () => {
  const mysy = await handleUserQuery(
    'MYSY me eligibility kya hai aur project cost diye bina margin money kitni hogi?',
    'hi'
  );
  assert.strictEqual(mysy.mode, 'multi_intent');
  assert.deepStrictEqual(mysy.intents, ['CHECK_ELIGIBILITY', 'CALCULATE']);
  assert.strictEqual(mysy.partialCalculation, true);
  assert.deepStrictEqual(mysy.calculationMissingInputs, ['project_cost']);
  assert.ok(mysy.reply.includes('मार्जिन मनी: ऋण राशि का 25%'));
  assert.ok(mysy.reply.includes('परियोजना लागत'));
  assert.ok(mysy.reply.includes('18-40 वर्ष'));
  console.log('✅ MYSY partial-answer: eligibility + rule + missing calculation input');

  const pmegp = await handleUserQuery(
    'PMEGP eligibility kya hai, subsidy kitni milegi, documents kya chahiye aur apply kaise karna hai?',
    'hi'
  );
  assert.strictEqual(pmegp.mode, 'multi_intent');
  assert.deepStrictEqual(pmegp.intents, ['CHECK_ELIGIBILITY', 'CALCULATE', 'LIST_DOCUMENTS', 'ASK_PROCESS']);
  assert.strictEqual(pmegp.partialCalculation, true);
  assert.ok(pmegp.reply.includes('आवश्यक दस्तावेज़'));
  assert.ok(pmegp.reply.includes('की प्रक्रिया'));
  console.log('✅ PMEGP partial-answer: eligibility + calculation clarification + documents + process');

  const cfc = await handleUserQuery(
    'ODOP CFC me process kya hai, documents kya chahiye aur project cost ₹5 crore hai to contribution kitna hoga?',
    'hi'
  );
  assert.strictEqual(cfc.mode, 'multi_intent');
  assert.deepStrictEqual(cfc.intents, ['CALCULATE', 'LIST_DOCUMENTS', 'ASK_PROCESS']);
  assert.strictEqual(cfc.partialCalculation, false);
  assert.ok(cfc.reply.includes('राज्य का हिस्सा (80%)'));
  assert.ok(cfc.reply.includes('आवश्यक दस्तावेज़ उपलब्ध नहीं हैं'));
  assert.ok(!cfc.reply.includes('•\n'));
  assert.ok(cfc.reply.includes('Diagnostic Study Report'));
  console.log('✅ ODOP CFC partial sections: calculation + no-docs disclosure + process');

  const pureConcept = await handleUserQuery('CFC kya hai?', 'hi');
  assert.strictEqual(pureConcept.mode, 'concept');
  console.log('✅ Pure concept isolation remains intact');

  console.log('\n✅ Phase 2D partial-answer characterization: 4/4 PASS');
})().catch(err => {
  console.error(`❌ Phase 2D partial-answer characterization FAILED: ${err.message}`);
  process.exit(1);
});

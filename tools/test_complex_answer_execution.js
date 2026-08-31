const assert = require('assert');
const { handleUserQuery } = require('../services/mainHandler');

(async () => {
  const cases = [
    {
      name: 'ODOP CFC definition + calculation',
      q: 'ODOP CFC kya hai aur ₹5 crore project par government aur SPV ka contribution kitna hoga?',
      intents: ['INFO_GET', 'CALCULATE']
    },
    {
      name: 'PMEGP eligibility + documents + portal + process',
      q: 'PMEGP eligibility kya hai, documents kya chahiye, official portal kaunsa hai aur apply kaise karna hai?',
      intents: ['CHECK_ELIGIBILITY', 'LIST_DOCUMENTS', 'ASK_PORTAL', 'ASK_PROCESS']
    },
    {
      name: 'MSE-CDP eligibility + process',
      q: 'MSE-CDP mein eligibility kya hai aur application process kya hai?',
      intents: ['CHECK_ELIGIBILITY', 'ASK_PROCESS']
    }
  ];

  for (const tc of cases) {
    const r = await handleUserQuery(tc.q, 'hi');
    assert.strictEqual(r?.mode, 'multi_intent', `${tc.name}: expected multi_intent`);
    for (const intent of tc.intents) {
      assert.ok(Array.isArray(r?.intents) && r.intents.includes(intent), `${tc.name}: missing ${intent}`);
    }
  }

  const pure = await handleUserQuery('ODOP CFC kya hai?', 'hi');
  assert.notStrictEqual(pure?.mode, 'multi_intent');

  console.log(`✅ Complex-answer execution characterization: ${cases.length + 1}/${cases.length + 1} PASS`);
})().catch(err => {
  console.error(`❌ Complex-answer execution characterization FAILED: ${err.message}`);
  process.exit(1);
});

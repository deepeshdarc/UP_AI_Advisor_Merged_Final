const assert = require('assert');
const { handleUserQuery } = require('../services/mainHandler');
(async()=>{
  const a = await handleUserQuery('ODOP CFC kya hai aur ₹5 crore project par government aur SPV ka contribution kitna hoga?', 'hi');
  assert.strictEqual(a.mode,'multi_intent');
  assert.ok(a.intents.includes('INFO_GET') && a.intents.includes('CALCULATE'));
  const b = await handleUserQuery('PMEGP eligibility kya hai, subsidy kitni milegi, documents kya chahiye aur apply kaise karna hai?', 'hi');
  assert.strictEqual(b.mode,'multi_intent');
  assert.ok(b.intents.includes('CHECK_ELIGIBILITY') && b.intents.includes('LIST_DOCUMENTS') && b.intents.includes('ASK_PROCESS'));
  const c = await handleUserQuery('ODOP CFC kya hai?', 'hi');
  assert.notStrictEqual(c.mode,'multi_intent');
  console.log('✅ Multi-intent execution characterization: 3/3 PASS');
})().catch(e=>{console.error(e.stack);process.exit(1)});

'use strict';
const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { handleCalculation } = require('../services/calculator');
const { getSchemeData } = require('../services/schemeData');

(async () => {
  const age = await mainHandler('मैं 10 साल का हूँ, मेरे लिए कौन सी योजना है?', 'hi', {});
  assert.strictEqual(age.mode, 'no_recommendation');

  const session = {};
  let first = await mainHandler('मेरी project cost 10 लाख है, PMEGP में मेरी subsidy कितनी होगी?', 'hi', session);
  session.context = { ...(session.context || {}), ...(first.updatedContext || {}) };
  if (first.scheme) session.activeScheme = first.scheme;
  const follow = await mainHandler('मैं सामान्य श्रेणी में हूँ और मेरा प्रोजेक्ट शहरी क्षेत्र में है।', 'hi', session);
  assert.strictEqual(follow.scheme?.id, 'CREDIT-004');
  assert.strictEqual(follow.mode, 'clarification_needed');
  assert.match(follow.reply, /क्षेत्र.*manufacturing.*service|manufacturing.*service/i);

  const allSchemes = await getSchemeData();
  const context = { activeScheme: null, allSchemes };
  const cases = [
    ['CM-YUVA me 15 lakh project me kitna loan milega?', 15],
    ['CM-YUVA me 20 lakh project me kitna loan milega?', 20],
    ['CM-YUVA me 8 lakh project me margin money kitni?', 0.8],
    ['CM-YUVA me 12 lakh project me bank loan kitna?', 12],
    ['MDA international fair me 2 lakh airfare par subsidy?', 1],
    ['Gateway Port me 20ft container transport 1 lakh par incentive?', 0.06]
  ];
  for (const [query, expected] of cases) {
    const result = handleCalculation({ originalQuestion: query, intent: 'calculation', entities: {}, keywords: query.split(' ') }, 'hi', { ...context });
    assert.ok(result?.reply, `No calculation result for ${query}`);
    const nums = (result.reply.match(/[\d,]+(?:\.\d+)?/g) || []).map(v => Number(v.replace(/,/g, '')));
    assert.ok(nums.some(n => Math.abs(n - expected) < 0.01), `${query}: expected ${expected}, got ${nums.join(',')}`);
  }

  console.log('✅ F4B targeted regression: age + PMEGP context + current calculator contract PASS');
})().catch(err => {
  console.error(`❌ F4B targeted regression FAILED: ${err.message}`);
  process.exit(1);
});

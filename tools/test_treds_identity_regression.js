const assert = require('assert');
const { getSchemes, getServices } = require('../services/schemeData');
const { mainHandler } = require('../services/mainHandler');
const { parseQuery } = require('../services/queryParser');

(async () => {
  const all = [...(await getSchemes()), ...(await getServices())];
  const forms = ['TReDS kya hai?', 'treds kya hota h', 'What is TReDS?'];
  for (const q of forms) {
    const p = parseQuery(q, all, {}, {});
    assert.equal(p.entities.entity_id, 'CONCEPT-004', `parser wrong for: ${q}`);
    assert.equal(p.intent, 'DEFINE_CONCEPT', `intent wrong for: ${q}`);
    const r = await mainHandler(q, 'hi', { sessionId: 'treds-regression', context: { userProfile: {}, activeEntity: null }, allSchemes: all });
    assert.equal(r.mode, 'concept', `mode wrong for: ${q}`);
    assert.equal(r.concept?.id || r.scheme?.id, 'CONCEPT-004', `handler wrong for: ${q}`);
    assert.ok(!/उद्यम पंजीकरण|udyam registration/i.test(String(r.reply || '')), `Udyam leaked into: ${q}`);
  }
  console.log('TReDS_IDENTITY_REGRESSION: PASS (3/3)');
})().catch(e => { console.error('TReDS_IDENTITY_REGRESSION: FAIL'); console.error(e.stack || e); process.exit(1); });

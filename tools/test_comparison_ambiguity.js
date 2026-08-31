const assert = require('assert');
const { getSchemeData } = require('../services/schemeData');
const { parseQuery } = require('../services/queryParser');
const { mainHandler } = require('../services/mainHandler');

function makeCtx(all, context = {}) {
  return { context, allSchemes: all,
    schemes: all.filter(x => !(x._isService || x.record_type === 'Service')),
    services: all.filter(x => x._isService || x.record_type === 'Service') };
}

(async () => {
  const all = await getSchemeData(true);
  const phrases = [
    'ODOP aur PMEGP mein kya antar hai?',
    'ODOP vs PMEGP',
    'PMEGP aur ODOP mein kya fark hai?',
    'ODOP Margin Money aur PMEGP compare karo'
  ];
  for (const q of phrases) {
    const p = parseQuery(q, all, {}, {});
    assert.ok(['AMBIGUOUS_COMPARISON_TARGET','COMPARE_SCHEMES'].includes(p.intent), `${q}: ${p.intent}`);
  }
  const base = makeCtx(all, { userProfile:{}, activeEntity:null, recommendationCandidates:null });
  const first = await mainHandler(phrases[0], 'hi', JSON.parse(JSON.stringify(base)));
  assert.strictEqual(first.mode, 'clarification_needed');
  assert.strictEqual(first.comparisonAmbiguity, true);
  assert.ok(first.candidates.length >= 2);
  assert.ok(first.comparisonFixedEntities.some(x => String(x.id) === 'CREDIT-004'));
  assert.strictEqual(first.updatedContext.pendingClarification.kind, 'comparison_entity_selection');
  const selectedCtx = JSON.parse(JSON.stringify(base));
  selectedCtx.context = { ...selectedCtx.context, ...first.updatedContext };
  const resumed = await mainHandler('1', 'hi', selectedCtx);
  assert.ok(resumed && ['comparison','comparison_result'].includes(String(resumed.mode)) || resumed?.component === 'ComparisonTable', `selection did not resume comparison: ${resumed?.mode}`);
  console.log('✅ Comparison ambiguity guard: 4/4 phrasing checks + clarification picker + numeric resume PASS');
})().catch(e => { console.error('❌ Comparison ambiguity guard FAILED:', e.stack || e.message); process.exitCode = 1; });

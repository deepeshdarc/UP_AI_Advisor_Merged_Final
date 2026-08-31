const assert = require('assert');
const { PROTECTED_MODES, PRESENTATION_ELIGIBLE_MODES } = require('../services/aiPresentationBridge');

test('V30 exports presentation eligibility sets and preserves protected modes', () => {
  assert.ok(PRESENTATION_ELIGIBLE_MODES instanceof Set);
  assert.ok(PROTECTED_MODES instanceof Set);
  for (const mode of ['scheme_detail_full','service_detail_full','info_get','concept','dic_info','dic_info_not_found','process']) {
    assert.ok(PRESENTATION_ELIGIBLE_MODES.has(mode));
    assert.ok(!PROTECTED_MODES.has(mode));
  }
  for (const mode of ['calculation','eligibility_check','eligibility_info','documents','comparison','multi_intent','clarification_needed']) {
    assert.ok(PROTECTED_MODES.has(mode));
    assert.ok(!PRESENTATION_ELIGIBLE_MODES.has(mode));
  }
  assert.strictEqual(PRESENTATION_ELIGIBLE_MODES.has('recommendation'), false);
});

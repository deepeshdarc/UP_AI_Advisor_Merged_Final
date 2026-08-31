const assert = require('assert');
const { PROTECTED_MODES, PRESENTATION_ELIGIBLE_MODES } = require('../services/aiPresentationBridge');

test('informational modes are presentation-eligible while protected factual modes remain protected', () => {
  for (const mode of ['scheme_detail_full','service_detail_full','info_get','concept','dic_info','dic_info_not_found','process']) {
    assert.ok(PRESENTATION_ELIGIBLE_MODES.has(mode), `${mode} should allow AI presentation`);
    assert.ok(!PROTECTED_MODES.has(mode), `${mode} must not remain protected`);
  }
  for (const mode of ['calculation','eligibility_check','eligibility_info','documents','comparison','multi_intent','clarification_needed']) {
    assert.ok(PROTECTED_MODES.has(mode), `${mode} must remain protected`);
    assert.ok(!PRESENTATION_ELIGIBLE_MODES.has(mode), `${mode} must not allow AI presentation`);
  }
});

test('unknown modes fail closed for presentation', () => {
  assert.strictEqual(PRESENTATION_ELIGIBLE_MODES.has('recommendation'), false);
  assert.strictEqual(PRESENTATION_ELIGIBLE_MODES.has(''), false);
});

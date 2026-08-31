const assert = require('assert');
const { PROTECTED_MODES } = require('../services/aiPresentationBridge');

describe('AI V17 presentation routing', () => {
  test('non-protected specific result is not blocked by mode name drift', () => {
    assert.ok(PROTECTED_MODES.has('calculation'));
    assert.ok(PROTECTED_MODES.has('clarification_needed'));
    assert.strictEqual(PROTECTED_MODES.has('scheme_info'), false);
    assert.strictEqual(PROTECTED_MODES.has('scheme_detail_full'), false);
  });
});

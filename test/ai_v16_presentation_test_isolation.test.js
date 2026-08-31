const assert = require('assert');

describe('AI V16 test isolation', () => {
  test('presentation layout test must not require a live provider', () => {
    const fs = require('fs');
    const path = require('path');
    const file = fs.readFileSync(path.join(__dirname, 'ai_v14_presentation_layout.test.js'), 'utf8');
    assert.ok(file.includes("jest.mock('../services/aiProviderManager'"));
    assert.ok(file.includes('AI NATURAL SUMMARY'));
  });
});

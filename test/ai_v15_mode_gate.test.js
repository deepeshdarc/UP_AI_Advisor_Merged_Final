const assert = require('assert');
const { aiAllowed } = require('../services/aiGate');

describe('AI V15 presentation mode gate', () => {
  const keys = ['AI_ENABLED', 'AI_MODE', 'AI_PRESENTATION_MODE'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  afterEach(() => {
    for (const k of keys) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
  });

  test('AI_MODE=presentation enables presentation-only gate', () => {
    process.env.AI_ENABLED = 'true';
    process.env.AI_MODE = 'presentation';
    delete process.env.AI_PRESENTATION_MODE;
    assert.strictEqual(aiAllowed({ presentationOnly: true }), true);
  });

  test('AI_MODE=off keeps presentation-only gate disabled', () => {
    process.env.AI_ENABLED = 'true';
    process.env.AI_MODE = 'off';
    process.env.AI_PRESENTATION_MODE = 'off';
    assert.strictEqual(aiAllowed({ presentationOnly: true }), false);
  });
});

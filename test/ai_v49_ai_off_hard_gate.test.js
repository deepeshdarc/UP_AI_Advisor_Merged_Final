const assert = require('assert');
const { getConfig } = require('../services/aiProviderManager');

describe('V49 AI OFF hard gate', () => {
  test('AI_ENABLED=false forces mode=off even when AI_MODE=presentation', () => {
    const oldProvider = process.env.AI_PROVIDER;
    const oldEnabled = process.env.AI_ENABLED;
    const oldMode = process.env.AI_MODE;
    try {
      process.env.AI_PROVIDER = 'local_gguf';
      process.env.AI_ENABLED = 'false';
      process.env.AI_MODE = 'presentation';
      const c = getConfig();
      assert.strictEqual(c.aiEnabled, false);
      assert.strictEqual(c.mode, 'off');
    } finally {
      if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
      if (oldEnabled === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = oldEnabled;
      if (oldMode === undefined) delete process.env.AI_MODE; else process.env.AI_MODE = oldMode;
    }
  });
});

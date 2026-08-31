const assert = require('assert');
const { getConfig } = require('../services/aiProviderManager');

test('local GGUF config preserves both model and legacy modelPath fields', () => {
  const oldProvider = process.env.AI_PROVIDER;
  const oldEnabled = process.env.AI_ENABLED;
  const oldPath = process.env.LOCAL_GGUF_MODEL_PATH;
  try {
    process.env.AI_PROVIDER = 'local_gguf';
    process.env.AI_ENABLED = 'true';
    delete process.env.LOCAL_GGUF_MODEL_PATH;
    const c = getConfig();
    assert.strictEqual(c.provider, 'local_gguf');
    assert.strictEqual(c.providers.local_gguf.model, 'models/llama3.gguf');
    assert.strictEqual(c.providers.local_gguf.modelPath, 'models/llama3.gguf');
  } finally {
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (oldEnabled === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = oldEnabled;
    if (oldPath === undefined) delete process.env.LOCAL_GGUF_MODEL_PATH; else process.env.LOCAL_GGUF_MODEL_PATH = oldPath;
  }
});

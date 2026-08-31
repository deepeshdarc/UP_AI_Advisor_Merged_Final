const assert = require('assert');

test('AI OFF disables presentation gate', () => {
  const { aiAllowed } = require('../services/aiGate');
  const old = process.env.AI_ENABLED;
  process.env.AI_ENABLED = 'false';
  try { assert.strictEqual(aiAllowed({ presentationOnly: true }), false); }
  finally { if (old === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = old; }
});

test('Local GGUF exposes both current and legacy model path', () => {
  const { getConfig } = require('../services/aiProviderManager');
  const oldProvider = process.env.AI_PROVIDER;
  const oldPath = process.env.LOCAL_GGUF_MODEL_PATH;
  process.env.AI_PROVIDER = 'local_gguf';
  process.env.LOCAL_GGUF_MODEL_PATH = 'models/llama3.gguf';
  try {
    const c = getConfig();
    assert.strictEqual(c.providers.local_gguf.model, 'models/llama3.gguf');
    assert.strictEqual(c.providers.local_gguf.modelPath, 'models/llama3.gguf');
  } finally {
    if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
    if (oldPath === undefined) delete process.env.LOCAL_GGUF_MODEL_PATH; else process.env.LOCAL_GGUF_MODEL_PATH = oldPath;
  }
});

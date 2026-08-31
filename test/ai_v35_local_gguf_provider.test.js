const assert = require('assert');

test('V35 local GGUF provider wiring is present and AI OFF stays authoritative', () => {
  const fs = require('fs');
  const apm = fs.readFileSync('services/aiProviderManager.js','utf8');
  const server = fs.readFileSync('server-improved.js','utf8');
  const bridge = fs.readFileSync('services/aiPresentationBridge.js','utf8');
  const local = fs.readFileSync('services/localLlamaService.js','utf8');
  assert.ok(apm.includes("case 'local_gguf'"));
  assert.ok(apm.includes('LOCAL_GGUF_MODEL_PATH'));
  assert.ok(server.includes("AI_PROVIDER || (envTrue(process.env.USE_LLAMA32) ? 'local_gguf' : 'none')"));
  assert.ok(local.includes('onTextChunk'));
  assert.ok(local.includes('streamFormatWithAI'));
  assert.ok(bridge.includes('presentationEnabled'));
  // AI OFF must still be a hard gate in the local provider itself.
  assert.ok(local.includes("if (!aiEnabled || !localRequested)"));
});

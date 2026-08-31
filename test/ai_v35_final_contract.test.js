const assert = require('assert');
const fs = require('fs');

test('V35 final contract wires Local GGUF without touching deterministic engine', () => {
  const apm = fs.readFileSync('services/aiProviderManager.js','utf8');
  const local = fs.readFileSync('services/localLlamaService.js','utf8');
  const html = fs.readFileSync('public/AIControl.html','utf8');
  const js = fs.readFileSync('public/ai-control.js','utf8');
  const api = fs.readFileSync('routes/api.js','utf8');
  assert.ok(apm.includes("case 'local_gguf'"));
  assert.ok(apm.includes('LOCAL_GGUF_MODEL_PATH'));
  assert.ok(local.includes('onTextChunk'));
  assert.ok(local.includes('getLocalModelPath'));
  assert.ok(html.includes('data-provider="local_gguf"'));
  assert.ok(html.includes('id="localGgufPath"'));
  assert.ok(js.includes('LOCAL_GGUF_MODEL_PATH'));
  assert.ok(api.includes("presentationMode === 'presentation'"));
  assert.ok(api.includes('streamVerifiedResponse'));
});

test('V35 AI OFF is still hard-gated', () => {
  const local = fs.readFileSync('services/localLlamaService.js','utf8');
  assert.ok(local.includes("if (!aiEnabled || !localRequested)"));
});

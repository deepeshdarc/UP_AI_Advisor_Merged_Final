const assert = require('assert');
const gate = require('../services/aiGate');

function run(value, provider = 'llama32') {
  process.env.AI_ENABLED = value;
  process.env.AI_PROVIDER = provider;
  return { enabled: gate.aiEnabled(), provider: gate.selectedProvider() };
}

const off = run('false', 'llama32');
assert.strictEqual(off.enabled, false);
assert.strictEqual(off.provider, 'none');

const on = run('true', 'llama32');
assert.strictEqual(on.enabled, true);
assert.strictEqual(on.provider, 'llama32');

const offWithOtherFlags = run('false', 'gemini');
process.env.USE_LLAMA32 = 'true';
process.env.USE_OLLAMA = 'true';
assert.strictEqual(offWithOtherFlags.enabled, false);
assert.strictEqual(gate.selectedProvider(), 'none');

console.log('AI_SWITCH_TEST: PASS');

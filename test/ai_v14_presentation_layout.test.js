const assert = require('assert');

jest.mock('../services/aiProviderManager', () => ({
  formatVerifiedResponse: jest.fn(async () => 'AI NATURAL SUMMARY'),
  getStatus: jest.fn(() => ({ provider: 'ollama', model: 'test-model' }))
}));

const { maybeFormatResponse } = require('../services/aiPresentationBridge');

describe('AI V14 presentation layout', () => {
  test('AI summary replaces inline duplicate reply and preserves verifiedReply separately', async () => {
    const oldProvider = process.env.AI_PROVIDER;
    const oldMode = process.env.AI_MODE;
    const oldEnabled = process.env.AI_ENABLED;
    try {
      process.env.AI_PROVIDER = 'ollama';
      process.env.AI_MODE = 'presentation';
      process.env.AI_ENABLED = 'true';
      const result = await maybeFormatResponse(
        'PMEGP kya hai',
        {
          mode: 'scheme_detail_full',
          reply: 'VERIFIED FULL DETAILS',
          scheme: { id: 'CREDIT-004', name: "Prime Minister's Employment Generation Programme (PMEGP)", description: 'New micro enterprise support.' }
        },
        'safe'
      );
      assert.strictEqual(result.formattedByAI, true);
      assert.strictEqual(result.verifiedReply, 'VERIFIED FULL DETAILS');
      assert.strictEqual(result.reply, 'AI NATURAL SUMMARY');
      assert.notStrictEqual(result.reply, result.verifiedReply);
    } finally {
      if (oldProvider === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = oldProvider;
      if (oldMode === undefined) delete process.env.AI_MODE; else process.env.AI_MODE = oldMode;
      if (oldEnabled === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = oldEnabled;
    }
  }, 5000);
});

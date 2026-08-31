const assert = require('assert');

jest.mock('../services/aiProviderManager', () => ({
  formatVerifiedResponse: jest.fn(async () => 'एक ही AI उत्तर'),
  getStatus: jest.fn(() => ({ provider: 'ollama' }))
}));

const { maybeFormatResponse } = require('../services/aiPresentationBridge');

describe('AI V26 single visible answer contract', () => {
  const keys = ['AI_PROVIDER','AI_MODE','AI_ENABLED','AI_PRESENTATION_MODE'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  afterEach(() => {
    for (const k of keys) {
      if (old[k] === undefined) delete process.env[k];
      else process.env[k] = old[k];
    }
  });

  test('presentation exposes one AI-polished visible reply while retaining verified source metadata', async () => {
    process.env.AI_PROVIDER = 'ollama';
    process.env.AI_MODE = 'presentation';
    process.env.AI_ENABLED = 'true';
    process.env.AI_PRESENTATION_MODE = 'safe';
    const result = await maybeFormatResponse('PMEGP ko simple Hindi me samjhao', {
      mode: 'scheme_detail_full',
      reply: 'VERIFIED ANSWER 15% 25% 35%',
      scheme: { id: 'CREDIT-004', name: 'PMEGP', description: 'Verified facts' }
    }, 'safe');
    assert.strictEqual(result.formattedByAI, true);
    assert.strictEqual(result.reply, 'एक ही AI उत्तर');
    assert.strictEqual(result.verifiedReply, 'VERIFIED ANSWER 15% 25% 35%');
  });

  test('AI OFF keeps deterministic reply', async () => {
    process.env.AI_PROVIDER = 'ollama';
    process.env.AI_MODE = 'off';
    process.env.AI_ENABLED = 'false';
    process.env.AI_PRESENTATION_MODE = 'off';
    const result = await maybeFormatResponse('PMEGP kya hai', {
      mode: 'scheme_detail_full',
      reply: 'VERIFIED ANSWER',
      scheme: { id: 'CREDIT-004', name: 'PMEGP' }
    }, 'off');
    assert.strictEqual(result.reply, 'VERIFIED ANSWER');
    assert.notStrictEqual(result.formattedByAI, true);
  });
});

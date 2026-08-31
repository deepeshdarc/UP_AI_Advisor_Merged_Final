const assert = require('assert');
const { maybeFormatResponse } = require('../services/aiPresentationBridge');

function base() {
  return { reply: 'VERIFIED ANSWER', mode: 'scheme_detail_full', scheme: { id: 'CREDIT-004', name: 'PMEGP' } };
}

describe('AI V28 single-visible-answer contract', () => {
  test('AI OFF returns the deterministic result unchanged', async () => {
    const oldMode = process.env.AI_MODE;
    const oldPresentation = process.env.AI_PRESENTATION_MODE;
    process.env.AI_MODE = 'off';
    process.env.AI_PRESENTATION_MODE = 'off';
    const input = base();
    const out = await maybeFormatResponse('PMEGP kya hai', input, 'off', 'hi');
    assert.strictEqual(out, input);
    process.env.AI_MODE = oldMode;
    process.env.AI_PRESENTATION_MODE = oldPresentation;
  });

  test('AI PRESENTATION delegates only the deterministic reply as authoritative input', async () => {
    const oldMode = process.env.AI_MODE;
    const oldPresentation = process.env.AI_PRESENTATION_MODE;
    const oldProvider = process.env.AI_PROVIDER;
    process.env.AI_MODE = 'presentation';
    process.env.AI_PRESENTATION_MODE = 'safe';
    process.env.AI_PROVIDER = 'none';
    const input = base();
    const out = await maybeFormatResponse('PMEGP kya hai', input, 'safe', 'hi');
    // No provider is configured, so the deterministic result must survive unchanged.
    assert.strictEqual(out.reply, input.reply);
    assert.strictEqual(out.mode, input.mode);
    process.env.AI_MODE = oldMode;
    process.env.AI_PRESENTATION_MODE = oldPresentation;
    process.env.AI_PROVIDER = oldProvider;
  });
});

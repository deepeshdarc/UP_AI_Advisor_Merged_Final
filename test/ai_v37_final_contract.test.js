const assert = require('assert');

describe('AI V37 final presentation contract', () => {
  test('protected factual modes remain deterministic', () => {
    const { maybeFormatResponse } = require('../services/aiPresentationBridge');
    const oldEnabled = process.env.AI_ENABLED;
    const oldMode = process.env.AI_MODE;
    process.env.AI_ENABLED = 'true';
    process.env.AI_MODE = 'presentation';
    try {
      const base = { mode: 'calculation', reply: 'Subsidy ₹3 lakh', component: null };
      return maybeFormatResponse('subsidy kitni', base, 'off', 'hi').then(result => {
        assert.strictEqual(result.reply, base.reply);
        assert.strictEqual(result.formattedByAI, undefined);
      });
    } finally {
      if (oldEnabled === undefined) delete process.env.AI_ENABLED; else process.env.AI_ENABLED = oldEnabled;
      if (oldMode === undefined) delete process.env.AI_MODE; else process.env.AI_MODE = oldMode;
    }
  });
});

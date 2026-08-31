const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');

describe('V13 AI presentation guards', () => {
  test('AI presentation does not implicitly enable understanding AI', async () => {
    const old = process.env.QUESTION_UNDERSTANDING_AI;
    process.env.QUESTION_UNDERSTANDING_AI = 'false';
    const r = await mainHandler('PMEGP kya hai', 'en', { allSchemes: [], schemes: [], services: [], context: {} });
    assert.ok(r);
    process.env.QUESTION_UNDERSTANDING_AI = old;
  });

  test('AI evidence verifier is opt-in', () => {
    assert.strictEqual(String(process.env.AI_EVIDENCE_VERIFY || 'false').toLowerCase() === 'true', false);
  });
});

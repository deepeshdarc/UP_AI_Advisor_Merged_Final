const { mainHandler } = require('../services/mainHandler');

describe('Intent-aware ambiguity must not intercept unrelated recommendation flows', () => {
  jest.setTimeout(60000);

  test('training + loan + marketing remains recommendation', async () => {
    const r = await mainHandler(
      'Main 29 saal ka hoon aur mujhe training + loan + marketing support chahiye. Mere business ke liye pehle kaunsi scheme dekhu?',
      'hi',
      {}
    );
    expect(r.mode).toBe('recommendation');
  });

  test('ODOP CFC + export multi-track remains recommendation or multi-intent', async () => {
    const r = await mainHandler(
      'Mera business ODOP product hai, CFC bhi banana hai aur export bhi karna hai. 3 scheme suggest karo.',
      'hi',
      {}
    );
    expect(['recommendation', 'multi_intent']).toContain(r.mode);
  });

  test('age recommendation remains age-safe', async () => {
    const ten = await mainHandler('मैं 10 साल का हूँ, मेरे लिए कौन सी योजना है?', 'hi', {});
    expect(['no_recommendation', 'clarification_needed']).toContain(ten.mode);
    expect(ten.schemes || []).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: 'CREDIT-001' })]));

    const fortyFive = await mainHandler('मैं 45 साल का हूँ, मेरे लिए कौन सी योजना है?', 'hi', {});
    expect(['no_recommendation', 'clarification_needed', 'recommendation']).toContain(fortyFive.mode);
  });
});

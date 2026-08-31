const { mainHandler } = require('../services/mainHandler');
const { handleCalculation } = require('../services/calculator');
const { getSchemeData } = require('../services/schemeData');

describe('Final golden/boundary regression fixes', () => {
  jest.setTimeout(60000);

  test('MUDRA eligibility remains eligibility_info', async () => {
    const result = await mainHandler('MUDRA loan kaun le sakta hai', 'hi', {});
    expect(result.mode).toBe('eligibility_info');
    expect(result.scheme?.id).toBe('CREDIT-005');
  });

  test('numeric calculation wrapper works with transformed scheme records', async () => {
    const all = await getSchemeData();
    const scheme = all.find(x => x.id === 'CREDIT-004');
    const result = handleCalculation({
      originalQuestion: 'PMEGP me 50 lakh manufacturing urban general',
      intent: 'calculation',
      entities: {},
      keywords: []
    }, 'hi', { activeScheme: scheme, allSchemes: all, sessionId: 'regression-wrapper' });
    expect(result.mode).toBe('calculation');
    expect(result.reply).toMatch(/7\.5/);
    expect(result.reply).toMatch(/5/);
    expect(result.reply).toMatch(/37\.5/);
  });

  test.each([
    ['MICE scheme me 99 participants', 0],
    ['MICE scheme me 100 participants', 6],
    ['MICE scheme me 101 participants', 6],
    ['MICE scheme me 250 participants', 6]
  ])('MICE numeric query %s returns final incentive ₹%s lakh', async (question, expectedFinal) => {
    const result = await mainHandler(question, 'hi', {});
    expect(result.mode).toBe('calculation');
    expect(result.scheme?.id).toBe('MKT-007');
    expect(result.reply).toContain(String(expectedFinal));
  });
});

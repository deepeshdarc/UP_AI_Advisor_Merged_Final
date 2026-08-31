const { handleCalculation } = require('../services/calculator');

describe('handleCalculation', () => {
  it('handles Hindi UP MSME policy subsidy questions as calculations', () => {
    const result = handleCalculation(
      {
        originalQuestion: 'UP MSME policy 2022 ke tahat 50 lakh ke investment par madhyanchal me kitni subsidy milegi'
      },
      'hi',
      { activeScheme: null, allSchemes: [] }
    );

    expect(result).not.toBeNull();
    expect(result.mode).toBe('calculation');
    expect(result.reply).toMatch(/सब्सिडी|₹|subsidy/i);
  });

  it('handles textile interest subsidy questions as calculations', () => {
    const result = handleCalculation(
      {
        originalQuestion: 'Textile policy mein 250 lakh plant machinery, 250 employment, Bundelkhand, aur 10 lakh annual interest paid par 7 saal ki interest subsidy kitni hogi'
      },
      'hi',
      { activeScheme: null, allSchemes: [] }
    );

    expect(result).not.toBeNull();
    expect(result.mode).toBe('calculation');
    expect(result.reply).toMatch(/ब्याज सब्सिडी|₹|वार्षिक/i);
  });
});

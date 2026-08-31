const { findLikelySchemes } = require('../services/dynamicResolver');

describe('dynamic resolver', () => {
  const schemes = [
    {
      id: 'CREDIT-004',
      name: 'PMEGP',
      short_name: 'PMEGP',
      keywords: ['pmegp', 'employment generation', 'rojgar'],
      description: 'Prime Minister Employment Generation Programme',
      eligibility: 'Youth and existing entrepreneurs',
      benefits: 'Loan subsidy and bank finance',
      category: 'credit',
      modules: {},
      _raw: {}
    },
    {
      id: 'CREDIT-003',
      name: 'ODOP Margin Money',
      short_name: 'ODOP Margin',
      keywords: ['odop', 'margin money', 'margin'],
      description: 'Margin money support for ODOP projects',
      eligibility: 'Eligible ODOP units',
      benefits: 'Subsidy support',
      category: 'credit',
      modules: {},
      _raw: {}
    }
  ];

  test('finds PMEGP from Hindi question keywords', () => {
    const matches = findLikelySchemes('मैं PMEGP योजना के बारे में जानना चाहता हूँ', schemes);
    expect(matches.some(s => s.id === 'CREDIT-004')).toBe(true);
  });

  test('finds ODOP margin money from a natural question', () => {
    const matches = findLikelySchemes('ODOP margin money ke liye subsidy kaise milti hai?', schemes);
    expect(matches.some(s => s.id === 'CREDIT-003')).toBe(true);
  });
});

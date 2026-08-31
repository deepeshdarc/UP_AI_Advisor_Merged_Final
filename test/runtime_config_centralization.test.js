const { getSearchConfig } = require('../services/searchConfig');
const ai = require('../services/aiProviderManager');

describe('runtime configuration centralization', () => {
  const saved = {};
  const keys = [
    'SEARCH_DEFAULT_LIMIT', 'SEARCH_MAX_RESULT_LIMIT', 'SEARCH_RECOMMENDATION_LIMIT',
    'SEARCH_TARGETED_LIMIT', 'SEARCH_HIGH_PRECISION_LIMIT', 'AI_PRESENTATION_MAX_TOKENS',
    'AI_PRESENTATION_MAX_TOKENS_MAX', 'AI_PRESENTATION_MAX_TOKENS_MIN'
  ];

  beforeEach(() => keys.forEach(k => { saved[k] = process.env[k]; }));
  afterEach(() => keys.forEach(k => { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }));

  test('search limits come from .env-backed runtime values', () => {
    process.env.SEARCH_DEFAULT_LIMIT = '17';
    process.env.SEARCH_MAX_RESULT_LIMIT = '31';
    process.env.SEARCH_RECOMMENDATION_LIMIT = '6';
    process.env.SEARCH_TARGETED_LIMIT = '4';
    process.env.SEARCH_HIGH_PRECISION_LIMIT = '2';
    const c = getSearchConfig();
    expect(c.defaultLimit).toBe(17);
    expect(c.maxResultLimit).toBe(31);
    expect(c.recommendationLimit).toBe(6);
    expect(c.targetedLimit).toBe(4);
    expect(c.highPrecisionLimit).toBe(2);
  });

  test('AI presentation budget is centrally configurable', () => {
    process.env.AI_PRESENTATION_MAX_TOKENS_MIN = '300';
    process.env.AI_PRESENTATION_MAX_TOKENS_MAX = '3000';
    process.env.AI_PRESENTATION_MAX_TOKENS = '2200';
    const c = ai.getConfig();
    expect(c.presentationMaxTokens).toBe(2200);
    expect(c.policy.presentationMaxTokensMin).toBe(300);
    expect(c.policy.presentationMaxTokensMax).toBe(3000);
  });
});

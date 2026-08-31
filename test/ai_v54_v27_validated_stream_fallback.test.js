const { buildDeterministicPresentationFallback, validatePresentationText, validatePresentationLanguage } = require('../services/aiProviderManager');

describe('AI V27 validated presentation fallback', () => {
  test('fallback preserves protected facts after invalid AI output', () => {
    const evidence = { name: "Prime Minister's Employment Generation Programme (PMEGP)", implementing_agency: 'KVIC', max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh', description: 'Central sector scheme for setting up new micro enterprises.', __userLanguage: 'hi' };
    const fallback = buildDeterministicPresentationFallback('PMEGP ko Hindi me batao', evidence);
    expect(validatePresentationText(fallback, evidence).ok).toBe(true);
    expect(validatePresentationLanguage(fallback, evidence).ok).toBe(true);
    expect(fallback).toContain('PMEGP');
    expect(fallback).toContain('KVIC');
    expect(fallback).toContain('₹50 lakh');
  });
});

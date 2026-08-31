const { validatePresentationText } = require('../services/aiProviderManager');

describe('AI V54 reverse acronym article normalization', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: 'Central sector scheme for setting up new micro enterprises.',
    max_limit: 'Manufacturing: ₹50 lakh / Service: ₹20 lakh',
    government_level: 'Central',
    implementing_agency: 'KVIC'
  };

  test('leading article before a verified acronym expansion is allowed', () => {
    const result = validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is a government scheme.",
      evidence
    );
    expect(result.ok).toBe(true);
  });

  test('unsupported KVIC expansion remains blocked', () => {
    const result = validatePresentationText(
      'The Khadi Village Industries Centre (KVIC) implements PMEGP.',
      evidence
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unsupported_acronym_expansion:KVIC');
  });
});

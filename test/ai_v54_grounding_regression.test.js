const { validatePresentationText } = require('../services/aiProviderManager');

describe('AI V54 grounding regression', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: "Government scheme for setting up new micro enterprises.",
    max_limit: "Manufacturing: ₹50 lakh; Service: ₹20 lakh",
    government_level: "Central",
    implementing_agency: "KVIC"
  };

  test('valid possessive PMEGP expansion is accepted', () => {
    expect(validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) is a government scheme.",
      evidence
    ).ok).toBe(true);
  });

  test('bare PMEGP usage is accepted', () => {
    expect(validatePresentationText(
      "PMEGP is a government scheme for new micro enterprises.",
      evidence
    ).ok).toBe(true);
  });

  test('unsupported KVIC expansion remains blocked', () => {
    const result = validatePresentationText(
      "The Khadi Village Industries Centre (KVIC) implements PMEGP.",
      evidence
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unsupported_acronym_expansion:KVIC');
  });

  test('unsupported currency conversion remains blocked', () => {
    const result = validatePresentationText(
      "PMEGP provides ₹50 lakh (approximately $67,000 USD) for manufacturing.",
      evidence
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unsupported_numeric_or_url:67');
  });
});

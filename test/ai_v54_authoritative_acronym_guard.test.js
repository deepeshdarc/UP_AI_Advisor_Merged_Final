const { validatePresentationText } = require('../services/aiProviderManager');

describe('AI V54 authoritative acronym guard', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: 'Central sector scheme for setting up new micro enterprises.',
    max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh',
    government_level: 'Central',
    implementing_agency: 'KVIC'
  };

  test('canonical PMEGP name is accepted', () => {
    expect(validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) is a government scheme.",
      evidence
    ).ok).toBe(true);
  });

  test('leading article does not create false positive', () => {
    expect(validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is a government scheme.",
      evidence
    ).ok).toBe(true);
  });

  test('bare PMEGP is accepted', () => {
    expect(validatePresentationText(
      'PMEGP is a government scheme for new micro enterprises.',
      evidence
    ).ok).toBe(true);
  });

  test('wrong KVIC expansion is blocked', () => {
    const r = validatePresentationText(
      'The Khadi Village Industries Centre (KVIC) implements PMEGP.',
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('unsupported_acronym_expansion:KVIC');
  });

  test('unsupported currency conversion is blocked', () => {
    const r = validatePresentationText(
      'PMEGP provides ₹50 lakh (approximately $67,000 USD) for manufacturing.',
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('unsupported_numeric_or_url:67');
  });

  test('malformed mixed-script acronym is blocked', () => {
    const r = validatePresentationText(
      'PMEGP is implemented through कVIC.',
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('malformed_mixed_script_acronym');
  });
});

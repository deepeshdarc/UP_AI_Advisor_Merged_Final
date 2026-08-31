const { validatePresentationText } = require('../services/aiProviderManager');

describe('AI V54 V21 validator order and omission semantics', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh',
    government_level: 'Central',
    __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
  };

  test('short presentation may omit unrelated scheme details', () => {
    expect(validatePresentationText('PMEGP is a government scheme.', evidence).ok).toBe(true);
  });

  test('canonical acronym expansion is accepted', () => {
    expect(validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    ).ok).toBe(true);
  });

  test('incorrect acronym expansion gets the correct acronym error', () => {
    const r = validatePresentationText(
      "Prime Minister's Enterprise Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('unsupported_acronym_expansion:PMEGP');
  });

  test('verified agency-only response is allowed', () => {
    const e = {
      name: "Prime Minister's Employment Generation Programme (PMEGP)",
      implementing_agency: 'Khadi Village Industries Centre (KVIC)',
      __verifiedReply: 'Implemented by Khadi Village Industries Centre (KVIC).'
    };
    expect(validatePresentationText(
      'Implemented by Khadi Village Industries Centre (KVIC).',
      e
    ).ok).toBe(true);
  });

  test('unsupported numeric value reaches numeric guard', () => {
    const r = validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC. ₹50 lakh and $67,000 USD.",
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/^unsupported_numeric_or_url:/);
  });
});

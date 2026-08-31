const { validatePresentationText } = require('../services/aiProviderManager');

describe('AI V54 minimal production guards', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh',
    government_level: 'Central',
    __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
  };

  test('canonical scheme + agency passes', () => {
    expect(validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    ).ok).toBe(true);
  });

  test('invented scheme name is rejected', () => {
    const r=validatePresentationText(
      'Kisan Vyapari Vikas Yojana (PMEGP) is a government scheme.',
      { ...evidence, implementing_agency: '' }
    );
    expect(r.ok).toBe(false);
  });

  test('invented Hindi agency is rejected', () => {
    const r=validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) इस योजना को किसान विभाग द्वारा संचालित किया जाता है।",
      evidence
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('missing_protected_field:implementing_agency');
  });

  test('internal prompt protocol leakage is rejected', () => {
    const r=validatePresentationText(
      'PRESENTATION_INSTRUCTION_BEGIN VERIFIED_ANSWER_BEGIN PMEGP is a scheme.',
      { ...evidence, implementing_agency: '' }
    );
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('internal_control_text_leak');
  });

  test('unsupported currency conversion remains rejected', () => {
    const r=validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC. ₹50 lakh is approximately $67,000 USD.",
      evidence
    );
    expect(r.ok).toBe(false);
  });
});

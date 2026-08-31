const { validatePresentationLanguage, buildModelSafePresentationPrompt } = require('../services/aiProviderManager');

describe('AI V24 live presentation hardening', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh'
  };

  test('Hindi accepts protected acronym and numeric facts', () => {
    const result = validatePresentationLanguage(
      'प्रधानमंत्री रोजगार सृजन कार्यक्रम (PMEGP) में विनिर्माण की अधिकतम सीमा ₹50 लाख है और इसे KVIC द्वारा लागू किया जाता है।',
      { ...evidence, __userLanguage: 'hi' }
    );
    expect(result.ok).toBe(true);
  });

  test('predominantly English output is rejected for Hindi', () => {
    const result = validatePresentationLanguage(
      'The scheme provides financial assistance for new micro enterprises and supports entrepreneurs.',
      { ...evidence, __userLanguage: 'hi' }
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('language_mismatch_hindi');
  });

  test('model-safe prompt has no legacy control delimiters', () => {
    const prompt = buildModelSafePresentationPrompt('PMEGP ko Hindi me short batao', {
      ...evidence,
      __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
    });
    expect(prompt).toContain('VERIFIED ANSWER:');
    expect(prompt).not.toContain('PRESENTATION_INSTRUCTION_BEGIN');
    expect(prompt).not.toContain('PROTECTED_FACTS_BEGIN');
    expect(prompt).not.toContain('TASK_TYPE: PRESENTATION_ONLY');
  });
});

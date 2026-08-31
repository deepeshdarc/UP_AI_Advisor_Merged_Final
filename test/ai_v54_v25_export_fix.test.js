const {
  buildModelSafePresentationPrompt,
  validatePresentationLanguage,
} = require('../services/aiProviderManager');

describe('AI V25 export fix', () => {
  test('model-safe presentation prompt is exported', () => {
    expect(typeof buildModelSafePresentationPrompt).toBe('function');
    const prompt = buildModelSafePresentationPrompt('PMEGP ko Hindi me short batao', {
      name: "Prime Minister's Employment Generation Programme (PMEGP)",
      implementing_agency: 'KVIC',
      max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh',
      __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
    });
    expect(prompt).toContain('VERIFIED ANSWER:');
    expect(prompt).not.toContain('PRESENTATION_INSTRUCTION_BEGIN');
    expect(prompt).not.toContain('PROTECTED_FACTS_BEGIN');
    expect(prompt).not.toContain('TASK_TYPE: PRESENTATION_ONLY');
  });

  test('V24 language hardening remains intact', () => {
    expect(validatePresentationLanguage(
      'प्रधानमंत्री रोजगार सृजन कार्यक्रम (PMEGP) में विनिर्माण की अधिकतम सीमा ₹50 लाख है और इसे KVIC द्वारा लागू किया जाता है।',
      { __userLanguage: 'hi' }
    ).ok).toBe(true);
  });
});

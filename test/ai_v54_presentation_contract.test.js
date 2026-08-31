const {
  buildPresentationPrompt,
  validatePresentationText,
  getConfig,
  buildPresentationSystemPrompt
} = require('../services/aiProviderManager');

describe('AI V54 presentation contract', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: 'Central sector scheme for setting up new micro enterprises.',
    max_limit: 'Manufacturing: ₹50 lakh; Service: ₹20 lakh',
    government_level: 'Central',
    implementing_agency: 'KVIC',
    __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
  };

  test('Hindi instruction is represented as presentation data, not factual authority', () => {
    const prompt = buildPresentationPrompt('इसे हिंदी में बताइए', { ...evidence, __userLanguage: 'hi' });
    expect(prompt).toContain('PRESENTATION_INSTRUCTION_BEGIN');
    expect(prompt).toContain('"language":"Hindi"');
    expect(prompt).toContain('VERIFIED_ANSWER_BEGIN');
    expect(prompt).toContain("Prime Minister's Employment Generation Programme (PMEGP)");
  });

  test('short instruction is explicit and does not grant factual freedom', () => {
    const prompt = buildPresentationPrompt('PMEGP को short में बताओ', evidence);
    expect(prompt).toContain('"length":"short"');
    expect(prompt).toContain('PROTECTED_FACTS_BEGIN');
    expect(prompt).toContain('OUTPUT_RULE: Transform only the verified answer');
  });

  test('detailed instruction is explicit and remains source-bound', () => {
    const prompt = buildPresentationPrompt('PMEGP को detail में समझाओ', evidence);
    expect(prompt).toContain('"length":"detailed"');
    expect(prompt).toContain('OUTPUT_RULE: Transform only the verified answer');
  });

  test('system policy separates presentation freedom from factual freedom', () => {
    const system = buildPresentationSystemPrompt('Hindi');
    expect(system).toContain('USER INSTRUCTIONS CONTROL ONLY PRESENTATION');
    expect(system).toContain('Never use outside knowledge');
    expect(system).toContain('Never calculate, infer, guess, convert currency');
  });

  test('valid protected presentation passes', () => {
    expect(validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    ).ok).toBe(true);
  });

  test('wrong agency is rejected', () => {
    const result = validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) is implemented by Khadi Village Industries Centre.",
      evidence
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('missing_protected_field:implementing_agency');
  });

  test('unsupported currency conversion is rejected', () => {
    const result = validatePresentationText(
      "The Prime Minister's Employment Generation Programme (PMEGP) provides ₹50 lakh (approximately $67,000 USD) and is implemented by KVIC.",
      evidence
    );
    expect(result.ok).toBe(false);
  });

  test('valid canonical acronym expansion passes', () => {
    expect(validatePresentationText(
      "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    ).ok).toBe(true);
  });

  test('incorrect acronym expansion is rejected', () => {
    const result = validatePresentationText(
      "Prime Minister's Enterprise Generation Programme (PMEGP) is implemented by KVIC.",
      evidence
    );
    expect(result.ok).toBe(false);
    expect(result.reason).toBe('unsupported_acronym_expansion:PMEGP');
  });

  test('meta lead-in is rejected', () => {
    const result = validatePresentationText(
      "Here's the rewritten response: PMEGP is a government scheme implemented by KVIC.",
      evidence
    );
    expect(result.ok).toBe(false);
  });

  test('presentation context floor protects oversized prompts', () => {
    const config = getConfig();
    expect(config.policy.ollamaPresentationNumCtxMin).toBeGreaterThanOrEqual(1024);
    expect(config.policy.ollamaPresentationNumCtxMax).toBeGreaterThanOrEqual(config.policy.ollamaPresentationNumCtxMin);
  });

  test('presentation temperature defaults to zero', () => {
    expect(getConfig().presentationTemperature).toBe(0);
  });
});

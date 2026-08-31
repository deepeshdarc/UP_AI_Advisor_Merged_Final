const fs = require('fs');
const path = require('path');
const {
  buildPresentationSystemPrompt,
  buildModelSafePresentationPrompt
} = require('../services/aiProviderManager');

describe('AI V26 presentation prompt compatibility', () => {
  test('legacy system-policy guard phrases remain present', () => {
    const system = buildPresentationSystemPrompt('Hindi');
    expect(system).toContain('USER INSTRUCTIONS CONTROL ONLY PRESENTATION');
    expect(system).toContain('Never use outside knowledge');
    expect(system).toContain('Never calculate, infer, guess, convert currency');
    expect(system).toContain('Never switch to English when Hindi is requested');
    expect(system).toContain('LANGUAGE-ONLY FOLLOW-UP');
    expect(system).toContain('do not repeat the entire detailed scheme card');
  });

  test('actual model-facing prompt remains marker-safe', () => {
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
});

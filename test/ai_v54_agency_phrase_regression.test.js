const assert = require('assert');
const { validatePresentationText, buildPresentationSystemPrompt, buildPresentationPrompt } = require('../services/aiProviderManager');

test('accepts exact agency phrase containing acronym in parentheses', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'Khadi Village Industries Centre (KVIC)',
    __verifiedReply: 'Implemented by Khadi Village Industries Centre (KVIC).'
  };
  const result = validatePresentationText(
    'The scheme is implemented by Khadi Village Industries Centre (KVIC).',
    evidence
  );
  assert.strictEqual(result.ok, true);
});

test('still rejects a different agency phrase', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    __verifiedReply: 'Implemented by KVIC.'
  };
  const result = validatePresentationText(
    'The scheme is implemented by Khadi Village Industries Centre.',
    evidence
  );
  assert.strictEqual(result.ok, false);
  assert.match(result.reason, /missing_protected_field:implementing_agency/);
});

test('legacy language/completeness guardrails remain present', () => {
  const system = buildPresentationSystemPrompt('Hindi');
  const prompt = buildPresentationPrompt('इसे हिंदी में बताओ', {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is implemented by KVIC."
  });
  assert.ok(system.includes('Do not summarize by omission'));
  assert.ok(prompt.includes('Do not summarize by omission'));
  assert.ok(system.includes('Never switch to English when Hindi is requested'));
  assert.ok(system.includes('LANGUAGE-ONLY FOLLOW-UP'));
  assert.ok(system.includes('do not repeat the entire detailed scheme card'));
});

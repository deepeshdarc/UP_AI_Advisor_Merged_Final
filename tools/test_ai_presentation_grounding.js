const assert = require('assert');
const { buildPresentationPrompt, validatePresentationText } = require('../services/aiProviderManager');

const evidence = {
  name: "Prime Minister's Employment Generation Programme (PMEGP)",
  description: 'Central sector scheme for setting up new micro enterprises, implemented by KVIC.',
  max_limit: 'Manufacturing: ₹50 lakh / Service: ₹20 lakh',
  implementing_agency: 'KVIC'
};

const prompt = buildPresentationPrompt('PMEGP kya hai', { ...evidence, __verifiedReply: 'PMEGP is a central sector scheme. Manufacturing: ₹50 lakh; Service: ₹20 lakh.' });
assert.ok(/expand acronyms/i.test(prompt), 'prompt must restrict unsupported acronym expansion');
assert.ok(/verified answer/i.test(prompt), 'prompt must identify verified answer as factual source');

const plain = validatePresentationText('PMEGP is a central sector scheme for new micro enterprises.', evidence);
assert.strictEqual(plain.ok, true, JSON.stringify(plain));

const hindiTransliteration = validatePresentationText('पीएमईजीपी (PMEGP) एक योजना है।', evidence);
assert.strictEqual(hindiTransliteration.ok, true, JSON.stringify(hindiTransliteration));

const bad = validatePresentationText('PMEGP (People Making Economic Growth Programme) is a scheme.', evidence);
assert.strictEqual(bad.ok, false);
assert.strictEqual(bad.reason, 'unsupported_acronym_expansion:PMEGP');

console.log('AI PRESENTATION GROUNDING: 4/4 PASS');

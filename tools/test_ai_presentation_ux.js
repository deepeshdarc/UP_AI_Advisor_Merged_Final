const assert = require('assert');
const { buildPresentationPrompt, buildCompactPresentationEvidence } = require('../services/aiProviderManager');

const evidence = {
  id: 'CREDIT-004',
  name: "Prime Minister's Employment Generation Programme (PMEGP)",
  description: 'Central sector scheme for setting up new micro enterprises.',
  category: 'Credit Assistance & Facilitation',
  max_limit: 'Manufacturing: ₹50 Lakh / Service: ₹20 Lakh',
  eligibility: ['Any individual above 18 years', 'No income ceiling'],
  benefits: ['Subsidy: General 15% urban / 25% rural; Special 25% urban / 35% rural'],
  required_documents: ['Aadhaar Card', 'PAN Card', 'Project Report'],
  application_process: 'Visit the portal and submit the application.'.repeat(50)
};

const overview = buildCompactPresentationEvidence(evidence, 'PMEGP kya hai');
assert.ok(!('documents' in overview), 'overview should not send documents');
assert.ok(!('process' in overview), 'overview should not send process');
assert.ok(Array.isArray(overview.eligibility), 'overview can include brief eligibility');

const prompt = buildPresentationPrompt('PMEGP kya hai', evidence);
assert.ok(prompt.length < 3000, `presentation prompt too large: ${prompt.length}`);
assert.ok(/polished|natural|concise|presentation/i.test(prompt), 'presentation prompt should contain presentation-quality instruction');
assert.ok(!/Maximum about 80 words/.test(prompt), 'legacy 80-word hardcode must not be required by the test');
console.log(`AI PRESENTATION UX COMPACTION: PASS | prompt=${prompt.length} chars`);

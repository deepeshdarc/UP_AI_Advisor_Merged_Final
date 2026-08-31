const assert = require('assert');
const { buildPresentationPrompt, buildCompactPresentationEvidence } = require('../services/aiProviderManager');
const huge = { id:'CREDIT-004', name:"Prime Minister's Employment Generation Programme (PMEGP)", description:'A '.repeat(2000), description_hi:'ब '.repeat(2000), eligibility:['18+ years','No income ceiling'], benefits:['Manufacturing: Max Project ₹50 Lakh','Service: Max Project ₹20 Lakh','Subsidy: General 15% urban / 25% rural; Special 25% urban / 35% rural'], required_documents:['Aadhaar Card','PAN Card','Project Report'], application_process:'Visit the official portal and apply online. '.repeat(100), application_portal:'https://www.kviconline.gov.in', source_url:'https://kviconline.gov.in/pmegpeportal/dashboard/notification/Revised_PMEGP_Scheme_Guidelines_07122023_compressed.pdf', calculation:{rules:Array.from({length:100},()=>({condition:'x',variables:{subsidy_rate:15}}))}};
const compact=buildCompactPresentationEvidence(huge); const prompt=buildPresentationPrompt('PMEGP kya hai?', huge);
assert.ok(prompt.length < 8000, `presentation prompt too large: ${prompt.length}`);
assert.ok(!JSON.stringify(compact).includes('subsidy_rate'));
assert.strictEqual(compact.id,'CREDIT-004'); assert.strictEqual(compact.application_portal,'https://www.kviconline.gov.in');
console.log(`AI PRESENTATION COMPACTION: PASS | prompt=${prompt.length} chars`);

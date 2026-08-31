const assert = require('assert');
const { handleUserQuery } = require('../services/mainHandler');
const schemes = require('../public/schemes.json').schemes;

(async () => {
  const changedIds = ['INFRA-003','CREDIT-001','TECH-002','TECH-003','CAP-001','INFRA-002','TECH-007','AWARD-001','INFRA-005','INFRA-006','MKT-001','MKT-002','MKT-003','CREDIT-005','SOCIAL-002'];
  for (const id of changedIds) {
    const r = schemes.find(x => x.id === id);
    assert.ok(r?.source_url, `${id}: source_url missing`);
    assert.ok(r?.source_type, `${id}: source_type missing`);
  }

  const r1 = await handleUserQuery('ODOP CFC kya hai?', 'hi');
  assert.ok(String(r1.reply).includes('आधिकारिक स्रोत / GO / दस्तावेज़'), 'ODOP CFC source footer missing');
  assert.ok(String(r1.reply).includes('https://msme1connect.up.gov.in/GovernmentScheme/GovernmentScheme638740901043892779.pdf'), 'ODOP CFC source URL missing from reply');

  const r2 = await handleUserQuery('CM-YUVA ki eligibility kya hai?', 'hi');
  assert.ok(String(r2.reply).includes('स्रोत / आधिकारिक संदर्भ') || String(r2.reply).includes('आधिकारिक स्रोत / GO / दस्तावेज़'), 'CM-YUVA source footer missing');
  assert.ok(String(r2.reply).includes('https://msme1connect.up.gov.in/scheme-list/mukhyamantri-yuva-udyami-vikas-abhiyan'), 'CM-YUVA source URL missing from reply');

  console.log(`✅ Source traceability: ${changedIds.length}/${changedIds.length} changed/high-impact scheme records have source_url + source_type`);
  console.log('✅ User-facing source footer: 2/2 PASS');
})();

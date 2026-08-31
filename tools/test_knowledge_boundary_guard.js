const assert = require('assert');
const { handleUserQuery } = require('../services/mainHandler');

(async () => {
  const outOfDomain = [
    'What is the capital of France?',
    'What is the capital of Germany?',
    'Who is the Prime Minister of Japan?',
    'What is the Pacific Ocean?',
    'How can I invest money?'
  ];
  for (const q of outOfDomain) {
    const r = await handleUserQuery(q, 'en');
    assert.notStrictEqual(r?.mode, 'scheme_detail_full', `${q}: scheme detail leaked`);
    assert.notStrictEqual(r?.mode, 'service_detail_full', `${q}: service detail leaked`);
    assert.notStrictEqual(r?.mode, 'process', `${q}: process leaked`);
    assert.ok(!r?.scheme?.id, `${q}: canonical entity leaked`);
  }

  const validDefinitions = [
    ['CFC kya hai?', 'CONCEPT-006'],
    ['ODOP CFC kya hai?', 'INFRA-003'],
    ['MUDRA kya hai?', 'CREDIT-005'],
    ['Working Capital kya hai?', 'CONCEPT-009']
  ];
  for (const [q, expectedId] of validDefinitions) {
    const r = await handleUserQuery(q, 'hi');
    assert.strictEqual(r?.scheme?.id, expectedId, `${q}: expected ${expectedId}, got ${r?.scheme?.id}`);
  }

  console.log(`✅ Knowledge-boundary characterization: ${outOfDomain.length}/${outOfDomain.length} OOD blocked; ${validDefinitions.length}/${validDefinitions.length} valid definitions preserved`);
})().catch(err => {
  console.error(`❌ Knowledge-boundary characterization FAILED: ${err.message}`);
  process.exitCode = 1;
});

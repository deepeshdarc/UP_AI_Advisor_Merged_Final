const assert = require('assert');
const { validatePresentationText } = require('../services/aiProviderManager');

test('rejects invented reverse acronym expansion', () => {
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    __verifiedReply: 'Implemented by KVIC.'
  };
  const result = validatePresentationText(
    'The scheme is implemented by Khadi Village Industries Centre (KVIC).',
    evidence
  );
  assert.strictEqual(result.ok, false);
  assert.match(result.reason, /unsupported_acronym_expansion:KVIC/);
});

test('accepts exact acronym expansion when supplied by evidence', () => {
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

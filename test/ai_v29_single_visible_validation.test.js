const assert = require('assert');

describe('AI V29 single-visible presentation validation', () => {
  test('valid short summary is not rejected for omitting unrelated verified details', () => {
    const { validatePresentationText } = require('../services/aiProviderManager');
    const evidence = {
      __verifiedReply: 'PMEGP summary. Portal https://www.kviconline.gov.in. Manufacturing ₹50 lakh. Service ₹20 lakh. Documents: Aadhaar, PAN, project report.',
      name: "Prime Minister's Employment Generation Programme (PMEGP)",
      description: 'Central sector scheme for new micro enterprises.',
      max_limit: '₹50 lakh / ₹20 lakh'
    };
    const r = validatePresentationText(
      'PMEGP एक सरकारी योजना है जो नए सूक्ष्म उद्यम शुरू करने में मदद करती है।',
      evidence
    );
    assert.strictEqual(r.ok, true);
  });

  test('new unsupported number is still rejected', () => {
    const { validatePresentationText } = require('../services/aiProviderManager');
    const evidence = {
      __verifiedReply: 'PMEGP में विनिर्माण सीमा ₹50 लाख है।',
      name: 'PMEGP'
    };
    const r = validatePresentationText('PMEGP में सीमा ₹99 लाख है।', evidence);
    assert.strictEqual(r.ok, false);
    assert.match(r.reason, /unsupported_numeric_or_url/);
  });
});

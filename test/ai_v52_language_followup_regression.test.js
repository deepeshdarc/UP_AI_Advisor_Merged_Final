const assert = require('assert');
const { mainHandler } = require('../services/mainHandler');
const { getSchemes, getServices } = require('../services/schemeData');

test('Hindi language follow-up with active scheme renders the active record in Hindi', async () => {
  const schemes = await getSchemes();
  const services = await getServices();
  const ctx = { schemes, services, allSchemes: [...schemes, ...services], context: { activeEntity: { type: 'scheme', id: 'TECH-008' }, preferredLanguage: 'en' } };
  const r = await mainHandler('hindi me batao bhai', 'hi', ctx);
  assert.strictEqual(r.mode, 'scheme_detail_full');
  assert.strictEqual(r.updatedContext.preferredLanguage, 'hi');
  assert.ok(/[\u0900-\u097F]/.test(String(r.reply)));
});

test('English language follow-up with active scheme renders the active record in English', async () => {
  const schemes = await getSchemes();
  const services = await getServices();
  const ctx = { schemes, services, allSchemes: [...schemes, ...services], context: { activeEntity: { type: 'scheme', id: 'TECH-008' }, preferredLanguage: 'hi' } };
  const r = await mainHandler('explain it in English please', 'en', ctx);
  assert.strictEqual(r.mode, 'scheme_detail_full');
  assert.strictEqual(r.updatedContext.preferredLanguage, 'en');
  assert.ok(/[A-Za-z]/.test(String(r.reply)));
});

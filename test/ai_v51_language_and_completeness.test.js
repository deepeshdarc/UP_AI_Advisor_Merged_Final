const fs = require('fs');
const path = require('path');
const { mainHandler } = require('../services/mainHandler');

test('current message language overrides stored preference except selection-only input', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  expect(src).toContain('const detectedLang = helpers.detectLanguage(originalQuestion);');
  expect(src).toContain('const selectionOnly = /^\\s*[\\d\\s,.-]+\\s*$/');
  expect(src).toContain('const lang = selectionOnly');
  expect(src).toContain('(session.context?.preferredLanguage || detectedLang)');
});

test('presentation stream no longer hard-caps every answer at 96 tokens', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  expect(src).toContain('providerStatus.presentationMaxTokens');
  expect(src).not.toContain('Math.min(96,');
});

test('presentation instructions forbid substantive omission and enforce requested language', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'aiProviderManager.js'), 'utf8');
  expect(src).toContain('Do not summarize by omission');
  expect(src).toContain('Never switch to English when Hindi is requested');
  expect(src).toContain('validatePresentationLanguage');
});

test('explicit Hindi presentation request with active scheme is treated as a language/presentation request', async () => {
  const { getSchemes, getServices } = require('../services/schemeData');
  const schemes = await getSchemes();
  const services = await getServices();
  const ctx = {
    schemes,
    services,
    allSchemes: [...schemes, ...services],
    context: {
      activeEntity: { type: 'scheme', id: 'TECH-008' },
      preferredLanguage: 'en'
    }
  };
  const r = await mainHandler('hindi me batao bhai', 'hi', ctx);
  expect(r.mode).toBe('scheme_detail_full');
  expect(r.updatedContext.preferredLanguage).toBe('hi');
  expect(String(r.reply)).toMatch(/[\u0900-\u097F]/);
});

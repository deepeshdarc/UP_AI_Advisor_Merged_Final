const fs = require('fs');
const path = require('path');

test('presentation route uses a larger budget and buffers AI output until final validation', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  expect(src).toContain('providerStatus.presentationMaxTokens');
  expect(src).toContain('maxTokens: providerStatus.presentationMaxTokens');
  expect(src).not.toContain('maxTokens: Math.min(2400');
  expect(src).toContain("writeEvent('token', { text: streamed });");
  expect(src).not.toContain("writeEvent('token', { text: token });");
  expect(src).toContain('grounding + language validation');
});

test('language-only requests instruct the AI not to repeat the entire detailed card', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'aiProviderManager.js'), 'utf8');
  expect(src).toContain('LANGUAGE-ONLY FOLLOW-UP');
  expect(src).toContain('do not repeat the entire detailed scheme card');
});

test('thinking indicator uses fixed horizontal dots without width animation', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');
  expect(src).toContain('display:inline-flex');
  expect(src).toContain('min-width:18px');
  expect(src).toContain('<i></i><i></i><i></i>');
  expect(src).not.toContain('odopThinkingEllipsis');
});

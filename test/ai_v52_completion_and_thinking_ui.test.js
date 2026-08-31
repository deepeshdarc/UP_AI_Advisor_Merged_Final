const fs = require('fs');
const path = require('path');

test('presentation route uses configured presentation token budget instead of the old 96-token cap', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'routes', 'api.js'), 'utf8');
  expect(src).toContain('providerStatus.presentationMaxTokens');
  expect(src).not.toContain('Math.min(96,');
});

test('presentation defaults permit complete answers through centralized AI policy', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'aiProviderManager.js'), 'utf8');
  expect(src).toContain("AI_PRESENTATION_MAX_TOKENS: '1800'");
  expect(src).toContain('AI_PRESENTATION_MAX_TOKENS_MAX');
  expect(src).toContain('policy.presentationMaxTokensMax');
  expect(src).toContain('FACTS ARE LOCKED');
  expect(src).toContain('Never use outside knowledge');
});

test('thinking indicator uses Thinking plus animated three dots', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'script-improved.js'), 'utf8');
  expect(src).toContain('Thinking<span class="thinking-ellipsis"');
  expect(src).toContain('display:inline-flex');
  expect(src).toContain('min-width:18px');
  expect(src).not.toContain('odopThinkingEllipsis');
  expect(src).not.toContain('उत्तर तैयार हो रहा है<span class="typing-ellipsis"');
});

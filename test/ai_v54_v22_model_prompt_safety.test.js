const fs = require('fs');
const path = require('path');
const { buildPresentationPrompt } = require('../services/aiProviderManager');

const src = fs.readFileSync(path.join(__dirname, '..', 'services', 'aiProviderManager.js'), 'utf8');

test('legacy presentation contract prompt remains intact', () => {
  const p = buildPresentationPrompt('PMEGP kya hai', {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    implementing_agency: 'KVIC',
    __verifiedReply: "Prime Minister's Employment Generation Programme (PMEGP) is a government scheme."
  });
  expect(p).toContain('PRESENTATION_INSTRUCTION_BEGIN');
  expect(p).toContain('VERIFIED_ANSWER_BEGIN');
  expect(p).toContain('PROTECTED_FACTS_BEGIN');
});

test('provider paths use the model-safe presentation prompt', () => {
  expect(src).toContain('function buildModelSafePresentationPrompt(question, evidence)');
  expect(src).toContain('const prompt = buildModelSafePresentationPrompt(question, evidence);');
  expect(src).toContain('buildModelSafePresentationPrompt(question, evidence),');
});

test('presentation calls use centralized policy values', () => {
  expect(src).toContain('maxTokens: limits.maxTokens');
  expect(src).toContain('temperature: c.presentationTemperature');
  expect(src).toContain('numCtx: limits.numCtx');
});

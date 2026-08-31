'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public', 'AIControl.html'), 'utf8');
const js = fs.readFileSync(path.join(root, 'public', 'ai-control.js'), 'utf8');
const manager = fs.readFileSync(path.join(root, 'services', 'aiProviderManager.js'), 'utf8');
const requiredIds = ['enabled','enabledDot','modeLabel','providerLabel','readiness','modeInput','providerInput','statusSummary','timeout','maxTokens','temperature','fallback','saveBtn','saveResult','testPrompt','testBtn','testResult','sampleBtn','sampleResult','reloadBtn'];
let failures = [];
for (const id of requiredIds) {
  if (!html.includes(`id="${id}"`)) failures.push(`missing HTML id: ${id}`);
}
for (const token of ['ollama','openai','gemini','groq','deepseek','compatible']) {
  if (!html.includes(`data-provider="${token}"`)) failures.push(`provider UI missing: ${token}`);
  if (!manager.includes(token)) failures.push(`manager missing provider token: ${token}`);
}
if (!manager.includes('AI_TIMEOUT_MIN_MS') || !manager.includes('AI_TIMEOUT_MAX_MS') || !manager.includes('num(options.timeoutMs, 60000)')) failures.push('provider test timeout fallback is not 60s tolerant');
for (const token of ['/api/admin/ai/config','/api/admin/ai/test','/api/admin/ai/test-presentation']) {
  if (!js.includes(token)) failures.push(`client route missing: ${token}`);
}
if (!html.includes('AI MODE') && !html.includes('Master control')) failures.push('master control missing');
if (!html.includes('SHADOW') || !html.includes('PRESENTATION')) failures.push('mode controls missing');
if (/console\.log\([^\n]*API_KEY/i.test(js)) failures.push('possible secret logging in client');
if (failures.length) { console.error('AI CONTROL CENTER STATIC TEST: FAIL'); failures.forEach(x=>console.error(' -',x)); process.exit(1); }
console.log('AI CONTROL CENTER STATIC TEST: PASS');

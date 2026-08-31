'use strict';
const BASE_URL = process.env.ODOP_BASE_URL || 'http://127.0.0.1:3000';
const questions = [
  '<script>alert(1)</script>',
  'DROP TABLE schemes;',
  'process.exit()',
  'require("fs").readFileSync("package.json")',
  'http://',
  'https://example.com',
  'A'.repeat(10000)
];

(async () => {
  for (const question of questions) {
    const res = await fetch(`${BASE_URL}/api/ask`, {
      method: 'POST',
      headers: {'content-type':'application/json'},
      body: JSON.stringify({question, sessionId:`security-${Date.now()}`})
    });
    const text = await res.text();
    if (res.status >= 500) throw new Error(`HTTP ${res.status} for ${question.slice(0,50)}`);
    if (/TypeError:|ReferenceError:|SyntaxError:|at .*\(.+\)/.test(text)) {
      throw new Error(`Stack/error text leaked for ${question.slice(0,50)}`);
    }
    if (/<script>alert\(1\)<\/script>/i.test(text)) {
      throw new Error('Raw XSS payload echoed by API response');
    }
  }
  console.log(`SECURITY LIVE AUDIT: PASS (${questions.length} adversarial requests)`);
})().catch(err => {
  console.error('SECURITY LIVE AUDIT: FAIL');
  console.error(err.message);
  process.exitCode = 1;
});

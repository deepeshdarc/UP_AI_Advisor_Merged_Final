'use strict';

const { streamVerifiedResponse, validatePresentationText } = require('../services/aiProviderManager');

async function main() {
  const question = 'PMEGP kya hai';
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: 'Central sector scheme for setting up new micro enterprises, implemented by KVIC.',
    max_limit: 'Manufacturing: ₹50 lakh / Service: ₹20 lakh',
    government_level: 'Central',
    implementing_agency: 'KVIC'
  };

  const started = Date.now();
  const stream = await streamVerifiedResponse(question, evidence, {
    provider: 'ollama',
    timeoutMs: Number(process.env.AI_OLLAMA_TEST_TIMEOUT_MS || 60000),
    maxTokens: 56,
    temperature: 0.1,
    numCtx: Number(process.env.OLLAMA_PRESENTATION_NUM_CTX || 1024)
  });

  let text = '';
  let chunks = 0;
  let firstMs = null;
  for await (const token of stream.iterator) {
    if (token) {
      if (firstMs === null) firstMs = Date.now() - started;
      chunks += 1;
      text += String(token);
    }
  }

  const clean = text.replace(/\s+/g, ' ').trim();
  const validation = validatePresentationText(clean, evidence);
  const lower = clean.toLowerCase();
  const refusal = /i can't|i cannot|i can’t|i'm sorry|i am sorry|as an ai|here is|here are/.test(lower);

  if (refusal) throw new Error(`Useless/meta output: ${clean || '<empty>'}`);
  if (!validation.ok) throw new Error(`Presentation grounding failed: ${validation.reason}`);
  if (chunks < 2) throw new Error(`Expected multiple stream chunks; got ${chunks}`);
  if (!clean || clean.length < 20) throw new Error(`Presentation output too short: ${clean}`);

  console.log('===============================================================================');
  console.log('ODOP AI ADVISOR — OLLAMA PRESENTATION QUALITY TEST V22');
  console.log(`Model    : ${stream.model || 'llama3.2:3b'}`);
  console.log(`First ms : ${firstMs}`);
  console.log(`Chunks   : ${chunks}`);
  console.log(`Chars    : ${clean.length}`);
  console.log(`Elapsed  : ${Date.now() - started} ms`);
  console.log('Status   : PASS');
  console.log('Text     : ' + clean);
  console.log('===============================================================================');
}

main().catch(err => {
  console.error('OLLAMA PRESENTATION QUALITY TEST V22: FAIL');
  console.error(err && err.stack ? err.stack : err);
  process.exit(1);
});

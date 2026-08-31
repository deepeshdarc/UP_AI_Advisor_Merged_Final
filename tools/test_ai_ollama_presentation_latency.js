const { streamVerifiedResponse, validatePresentationText, validatePresentationLanguage, getStatus } = require('../services/aiProviderManager');

(async () => {
  const config = getStatus();
  const evidence = {
    name: "Prime Minister's Employment Generation Programme (PMEGP)",
    description: "Government scheme for setting up new micro enterprises.",
    max_limit: "Manufacturing: ₹50 lakh; Service: ₹20 lakh",
    government_level: "Central",
    implementing_agency: "KVIC",
    __userLanguage: 'hi'
  };
  const started = Date.now();
  const s = await streamVerifiedResponse('PMEGP को हिंदी में संक्षेप में बताओ', evidence, {
    provider: 'ollama',
    timeoutMs: config.presentationTimeoutMs,
    maxTokens: config.presentationMaxTokens,
    numCtx: config.policy.ollamaPresentationNumCtx,
    temperature: 0.1,
  });
  let text = '';
  let chunks = 0;
  let firstMs = null;
  for await (const chunk of s.iterator) {
    if (chunk) {
      if (firstMs === null) firstMs = Date.now() - started;
      text += chunk;
      chunks++;
    }
  }
  const bad = /i can't|i cannot|i\s+can’t|here are|as an ai|i'm sorry/i.test(text);
  const plainAcronymProbe = validatePresentationText('PMEGP is a government scheme for new micro enterprises.', evidence);
  if (!plainAcronymProbe.ok) {
    console.error('OLLAMA PRESENTATION LATENCY/QUALITY: FAIL');
    console.error(JSON.stringify({ firstMs, chunks, chars: text.length, plainAcronymProbe }, null, 2));
    process.exit(1);
  }
  const grounding = validatePresentationText(text, evidence);
  const language = validatePresentationLanguage(text, { ...evidence, __userLanguage: 'hi' });
  if (!text.trim() || chunks < 2 || bad || !grounding.ok || !language.ok) {
    console.error('OLLAMA PRESENTATION LATENCY/QUALITY: FAIL');
    console.error(JSON.stringify({firstMs, chunks, chars:text.length, text, grounding, language}, null, 2));
    process.exit(1);
  }
  console.log('===============================================================================');
  console.log('ODOP AI ADVISOR — OLLAMA PRESENTATION LATENCY TEST V24');
  console.log(`First ms : ${firstMs}`);
  console.log(`Chunks   : ${chunks}`);
  console.log(`Chars    : ${text.length}`);
  console.log(`Elapsed  : ${Date.now()-started} ms`);
  console.log('Status   : PASS');
  console.log(`Text     : ${text.trim()}`);
  console.log('===============================================================================');
})().catch(err => {
  console.error('OLLAMA PRESENTATION LATENCY/QUALITY: FAIL');
  console.error(err.stack || err.message || err);
  process.exit(1);
});

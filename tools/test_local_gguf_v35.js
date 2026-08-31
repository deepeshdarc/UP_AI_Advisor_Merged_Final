'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
process.env.AI_ENABLED = 'true';
process.env.AI_PROVIDER = 'local_gguf';
process.env.LOCAL_GGUF_PRELOAD_ON_START = 'false';
const modelPath = path.resolve(process.env.LOCAL_GGUF_MODEL_PATH || path.join(process.cwd(), 'models', 'llama3.gguf'));

(async () => {
  console.log('==============================================================================');
  console.log('ODOP AI ADVISOR — V35 DIRECT LOCAL GGUF ACCEPTANCE');
  console.log(`Model    : ${modelPath}`);
  console.log(`Exists   : ${fs.existsSync(modelPath)}`);
  if (!fs.existsSync(modelPath)) {
    console.error('OVERALL: FAIL — models\\llama3.gguf is required for this acceptance test');
    process.exitCode = 2;
    return;
  }
  const { initLocalAI, getLocalAIStatus, streamFormatWithAI } = require('../services/localLlamaService');
  const started = Date.now();
  const ok = await initLocalAI();
  const status = getLocalAIStatus();
  console.log(`Loaded   : ${ok && status.loaded}`);
  console.log(`Load ms  : ${Date.now() - started}`);
  if (!ok || !status.loaded) throw new Error(status.error || 'GGUF failed to load');
  let text = '';
  let chunks = 0;
  const streamStarted = Date.now();
  const iterator = streamFormatWithAI('PMEGP kya hai', {
    __userLanguage: 'natural Hinglish',
    __verifiedReply: 'PMEGP ek central sector scheme hai. Manufacturing project limit ₹50 lakh hai aur service project limit ₹20 lakh hai.'
  }, { maxTokens: 72, contextSize: 1024, temperature: 0.1 });
  for await (const chunk of iterator) { chunks++; text += chunk; }
  const firstTiming = Date.now() - streamStarted;
  console.log(`Chunks   : ${chunks}`);
  console.log(`Chars    : ${text.length}`);
  console.log(`Total ms : ${Date.now() - streamStarted}`);
  console.log(`Text     : ${text.trim()}`);
  if (chunks < 2) throw new Error('GGUF did not stream multiple chunks');
  if (text.trim().length < 20) throw new Error('GGUF output is too short');
  if (/I can'?t|I cannot|I apologize|as an ai/i.test(text)) throw new Error('GGUF returned refusal/meta text');
  console.log('OVERALL: PASS');
})().catch(err => { console.error(`OVERALL: FAIL — ${err.message}`); process.exitCode = 1; });

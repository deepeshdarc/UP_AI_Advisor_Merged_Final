'use strict';
const { warmupOllama } = require('../services/aiProviderManager');
(async () => {
  const result = await warmupOllama({ timeoutMs: 60000 });
  console.log('===============================================================================');
  console.log('ODOP AI ADVISOR — OLLAMA WARMUP TEST V23');
  console.log(`Model     : ${result.model}`);
  console.log(`Latency   : ${result.latencyMs} ms`);
  console.log(`KeepAlive : ${result.keepAlive}`);
  console.log(`Status    : ${result.ok ? 'PASS' : 'FAIL'}`);
  console.log('===============================================================================');
  if (!result.ok) process.exit(1);
})().catch((err) => { console.error('OLLAMA WARMUP TEST V23: FAIL'); console.error(err?.stack || err); process.exit(1); });

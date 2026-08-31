'use strict';
const assert = require('assert');
const http = require('http');

async function collect(iterable) {
  let text = '';
  for await (const chunk of iterable) text += chunk;
  return text;
}

(async () => {
  const server = http.createServer((req, res) => {
    if (req.url === '/api/generate') {
      res.writeHead(200, { 'content-type': 'application/x-ndjson' });
      res.write(JSON.stringify({ response: 'Hello ' }) + '\n');
      setTimeout(() => {
        res.write(JSON.stringify({ response: 'stream' }) + '\n');
        res.write(JSON.stringify({ done: true }) + '\n');
        res.end();
      }, 10);
      return;
    }
    if (req.url === '/v1/chat/completions') {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'Hello ' } }] }) + '\n\n');
      setTimeout(() => {
        res.write('data: ' + JSON.stringify({ choices: [{ delta: { content: 'compatible' } }] }) + '\n\n');
        res.write('data: [DONE]\n\n');
        res.end();
      }, 10);
      return;
    }
    if (req.url.startsWith('/v1beta/models/') && req.url.includes(':streamGenerateContent')) {
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hello ' }] } }] }) + '\n\n');
      setTimeout(() => {
        res.write('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'gemini' }] } }] }) + '\n\n');
        res.end();
      }, 10);
      return;
    }
    res.writeHead(404); res.end();
  });

  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  const { streamText } = require('../services/aiProviderManager');
  process.env.OLLAMA_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.OLLAMA_MODEL = 'test-model';
  process.env.GROQ_BASE_URL = `http://127.0.0.1:${port}/v1`;
  process.env.GROQ_MODEL = 'test-groq';
  process.env.GROQ_API_KEY = 'test-key';
  process.env.GEMINI_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.GEMINI_MODEL = 'test-gemini';
  process.env.GEMINI_API_KEY = 'test-key';

  assert.strictEqual(await collect(streamText('x', { provider: 'ollama', timeoutMs: 5000, maxTokens: 20 })), 'Hello stream');
  assert.strictEqual(await collect(streamText('x', { provider: 'groq', timeoutMs: 5000, maxTokens: 20 })), 'Hello compatible');
  assert.strictEqual(await collect(streamText('x', { provider: 'gemini', timeoutMs: 5000, maxTokens: 20 })), 'Hello gemini');

  server.close();
  console.log('AI STREAMING PROVIDER TEST: 3/3 PASS');
})().catch(err => {
  console.error('AI STREAMING PROVIDER TEST: FAIL');
  console.error(err);
  process.exitCode = 1;
});

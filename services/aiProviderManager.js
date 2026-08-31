'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PROJECT_ROOT = path.join(__dirname, '..');
const ENV_PATH = path.join(PROJECT_ROOT, '.env');
const ENV_BACKUP_DIR = path.join(PROJECT_ROOT, '.data', 'ai-config-backups');
const { getSearchConfig, SEARCH_DEFAULTS } = require('./searchConfig');

const AI_POLICY_DEFAULTS = {
  maxTokensMin: 50,
  maxTokensMax: 4000,
  presentationMaxTokensMin: 320,
  presentationMaxTokensMax: 2400,
  timeoutMinMs: 1000,
  timeoutMaxMs: 120000,
  presentationTimeoutMinMs: 10000,
  presentationTimeoutMaxMs: 120000,
  streamFirstTokenTimeoutMinMs: 5000,
  streamFirstTokenTimeoutMaxMs: 60000,
  streamStallTimeoutMinMs: 3000,
  streamStallTimeoutMaxMs: 30000
};

const DEFAULTS = {
  AI_ENABLED: 'false',
  AI_MODE: 'off',
  AI_PROVIDER: 'ollama',
  AI_PRESENTATION_MODE: 'off',
  AI_PRESENTATION_ONLY: 'true',
  AI_ALLOW_CALCULATION: 'false',
  AI_ALLOW_SCHEME_SELECTION: 'false',
  AI_ALLOW_FACT_GENERATION: 'false',
  AI_FALLBACK_TO_DETERMINISTIC: 'true',
  AI_TIMEOUT_MS: '60000',
  AI_MAX_TOKENS: '800',
  AI_PRESENTATION_MAX_TOKENS: '1800',
  AI_PRESENTATION_TIMEOUT_MS: '60000',
  AI_STREAM_FIRST_TOKEN_TIMEOUT_MS: '10000',
  AI_STREAM_STALL_TIMEOUT_MS: '5000',
  AI_TEMPERATURE: '0.2',
  AI_PRESENTATION_TEMPERATURE: '0',
  AI_MAX_TOKENS_MIN: String(AI_POLICY_DEFAULTS.maxTokensMin),
  AI_MAX_TOKENS_MAX: String(AI_POLICY_DEFAULTS.maxTokensMax),
  AI_PRESENTATION_MAX_TOKENS_MIN: String(AI_POLICY_DEFAULTS.presentationMaxTokensMin),
  AI_PRESENTATION_MAX_TOKENS_MAX: String(AI_POLICY_DEFAULTS.presentationMaxTokensMax),
  AI_TIMEOUT_MIN_MS: String(AI_POLICY_DEFAULTS.timeoutMinMs),
  AI_TIMEOUT_MAX_MS: String(AI_POLICY_DEFAULTS.timeoutMaxMs),
  AI_PRESENTATION_TIMEOUT_MIN_MS: String(AI_POLICY_DEFAULTS.presentationTimeoutMinMs),
  AI_PRESENTATION_TIMEOUT_MAX_MS: String(AI_POLICY_DEFAULTS.presentationTimeoutMaxMs),
  AI_STREAM_FIRST_TOKEN_TIMEOUT_MIN_MS: String(AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMinMs),
  AI_STREAM_FIRST_TOKEN_TIMEOUT_MAX_MS: String(AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMaxMs),
  AI_STREAM_STALL_TIMEOUT_MIN_MS: String(AI_POLICY_DEFAULTS.streamStallTimeoutMinMs),
  AI_STREAM_STALL_TIMEOUT_MAX_MS: String(AI_POLICY_DEFAULTS.streamStallTimeoutMaxMs),
  AI_LOCAL_FIRST_TOKEN_TIMEOUT_MS: '45000',
  AI_REMOTE_FIRST_TOKEN_TIMEOUT_MS: '10000',
  OLLAMA_PRESENTATION_NUM_CTX_MIN: '1024',
  OLLAMA_PRESENTATION_NUM_CTX_MAX: '8192',
  OLLAMA_WARMUP_TIMEOUT_MIN_MS: '5000',
  OLLAMA_WARMUP_TIMEOUT_MAX_MS: '60000',
  AI_UNDERSTANDING_MAX_TOKENS: '150',
  AI_FORMATTING_MAX_TOKENS: '250',
  AI_PRESENTATION_MAX_PROMPT_CHARS: '12000',
  AI_PRESENTATION_QUESTION_MAX_CHARS: '240',
  AI_STREAM_QUESTION_MAX_CHARS: '500',
  AI_STREAM_VERIFIED_REPLY_MAX_CHARS: '20000',
  AI_TEST_MODEL: 'auto',
  AI_UNDERSTANDING_MODE: 'off',
  QUESTION_UNDERSTANDING_AI: 'false',
  OLLAMA_BASE_URL: 'http://127.0.0.1:11434',
  OLLAMA_MODEL: 'llama3.2:3b',
  OPENAI_BASE_URL: 'https://api.openai.com/v1',
  OPENAI_MODEL: 'gpt-4o-mini',
  GEMINI_BASE_URL: 'https://generativelanguage.googleapis.com',
  GEMINI_MODEL: 'gemini-2.5-flash',
  GROQ_BASE_URL: 'https://api.groq.com/openai/v1',
  GROQ_MODEL: 'llama-3.3-70b-versatile',
  DEEPSEEK_BASE_URL: 'https://api.deepseek.com/v1',
  DEEPSEEK_MODEL: 'deepseek-chat',
  AI_COMPATIBLE_BASE_URL: '',
  AI_COMPATIBLE_MODEL: '',
  LOCAL_GGUF_MODEL_PATH: 'models/llama3.gguf',
  LOCAL_GGUF_PRELOAD_ON_START: 'true',
  LOCAL_GGUF_CONTEXT_SIZE: '8192',
};

const MANAGED_KEYS = Object.keys(DEFAULTS).concat(Object.keys(SEARCH_DEFAULTS), [
  'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GROQ_API_KEY', 'DEEPSEEK_API_KEY',
  'AI_COMPATIBLE_API_KEY', 'AI_PROVIDER_API_KEY'
]);

function bool(v, fallback = false) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return fallback;
  return ['1', 'true', 'yes', 'on'].includes(s);
}

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function readDotEnv() {
  try {
    return fs.existsSync(ENV_PATH) ? require('dotenv').parse(fs.readFileSync(ENV_PATH, 'utf8')) : {};
  } catch (err) {
    console.warn('[AIConfig] .env read failed:', err.message);
    return {};
  }
}

function reloadManagedEnv() {
  const parsed = readDotEnv();
  for (const key of MANAGED_KEYS) {
    if (Object.prototype.hasOwnProperty.call(parsed, key)) {
      process.env[key] = String(parsed[key]);
    } else if (Object.prototype.hasOwnProperty.call(DEFAULTS, key)) {
      process.env[key] = DEFAULTS[key];
    }
  }
  return parsed;
}

function ensureEnvFile() {
  const secretDefaults = {
    OPENAI_API_KEY: '',
    GEMINI_API_KEY: '',
    GROQ_API_KEY: '',
    DEEPSEEK_API_KEY: '',
    AI_COMPATIBLE_API_KEY: ''
  };
  if (!fs.existsSync(ENV_PATH)) {
    const lines = Object.entries({ ...DEFAULTS, ...SEARCH_DEFAULTS }).map(([k, v]) => `${k}=${v}`);
    for (const [k, v] of Object.entries(secretDefaults)) lines.push(`${k}=${v}`);
    fs.writeFileSync(ENV_PATH, `${lines.join('\n')}\n`, 'utf8');
    return;
  }

  // Safe migration: append only missing managed defaults; never overwrite the
  // user's existing .env values or unrelated custom entries.
  const existing = fs.readFileSync(ENV_PATH, 'utf8');
  const missing = Object.entries({ ...DEFAULTS, ...SEARCH_DEFAULTS, ...secretDefaults })
    .filter(([key]) => !new RegExp(`^\\s*${key}\\s*=`, 'm').test(existing))
    .map(([key, value]) => `${key}=${value}`);
  if (missing.length) fs.writeFileSync(ENV_PATH, `${existing.replace(/\n+$/, '')}\n${missing.join('\n')}\n`, 'utf8');
}

function maskSecret(value) {
  const s = String(value || '');
  if (!s) return { configured: false, masked: '' };
  if (s.length <= 8) return { configured: true, masked: '••••••••' };
  return { configured: true, masked: `${s.slice(0, 3)}••••••••${s.slice(-4)}` };
}

function sanitizeProviderName(value) {
  return String(value || 'ollama').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function getConfig() {
  let provider = sanitizeProviderName(process.env.AI_PROVIDER || DEFAULTS.AI_PROVIDER);
  if (provider === 'llama32') provider = 'local_gguf';
  const aiEnabled = bool(process.env.AI_ENABLED);
  const modeRaw = String(process.env.AI_MODE || '').trim().toLowerCase();
  // AI_ENABLED is the authoritative master switch. A stale AI_MODE must never
  // be able to reactivate AI after the user has explicitly disabled it.
  const mode = !aiEnabled
    ? 'off'
    : (['off', 'shadow', 'presentation'].includes(modeRaw) ? modeRaw : 'presentation');

  return {
    aiEnabled,
    mode,
    provider,
    presentationOnly: bool(process.env.AI_PRESENTATION_ONLY, true),
    allowCalculation: bool(process.env.AI_ALLOW_CALCULATION),
    allowSchemeSelection: bool(process.env.AI_ALLOW_SCHEME_SELECTION),
    allowFactGeneration: bool(process.env.AI_ALLOW_FACT_GENERATION),
    fallbackToDeterministic: bool(process.env.AI_FALLBACK_TO_DETERMINISTIC, true),
    timeoutMs: Math.max(num(process.env.AI_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.timeoutMinMs), Math.min(num(process.env.AI_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.timeoutMaxMs), num(process.env.AI_TIMEOUT_MS, 15000))),
    maxTokens: Math.max(num(process.env.AI_MAX_TOKENS_MIN, AI_POLICY_DEFAULTS.maxTokensMin), Math.min(num(process.env.AI_MAX_TOKENS_MAX, AI_POLICY_DEFAULTS.maxTokensMax), Math.floor(num(process.env.AI_MAX_TOKENS, 800)))),
    presentationMaxTokens: Math.max(num(process.env.AI_PRESENTATION_MAX_TOKENS_MIN, AI_POLICY_DEFAULTS.presentationMaxTokensMin), Math.min(num(process.env.AI_PRESENTATION_MAX_TOKENS_MAX, AI_POLICY_DEFAULTS.presentationMaxTokensMax), Math.floor(num(process.env.AI_PRESENTATION_MAX_TOKENS, 1800)))),
    presentationTimeoutMs: Math.max(num(process.env.AI_PRESENTATION_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.presentationTimeoutMinMs), Math.min(num(process.env.AI_PRESENTATION_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.presentationTimeoutMaxMs), num(process.env.AI_PRESENTATION_TIMEOUT_MS, 60000))),
    streamFirstTokenTimeoutMs: Math.max(num(process.env.AI_STREAM_FIRST_TOKEN_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMinMs), Math.min(num(process.env.AI_STREAM_FIRST_TOKEN_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMaxMs), num(process.env.AI_STREAM_FIRST_TOKEN_TIMEOUT_MS, 20000))),
    streamStallTimeoutMs: Math.max(num(process.env.AI_STREAM_STALL_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.streamStallTimeoutMinMs), Math.min(num(process.env.AI_STREAM_STALL_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.streamStallTimeoutMaxMs), num(process.env.AI_STREAM_STALL_TIMEOUT_MS, 10000))),
    temperature: Math.max(0, Math.min(1, num(process.env.AI_TEMPERATURE, 0.2))),
    presentationTemperature: Math.max(0, Math.min(1, num(process.env.AI_PRESENTATION_TEMPERATURE, 0))),
    policy: {
      maxTokensMin: num(process.env.AI_MAX_TOKENS_MIN, AI_POLICY_DEFAULTS.maxTokensMin),
      maxTokensMax: num(process.env.AI_MAX_TOKENS_MAX, AI_POLICY_DEFAULTS.maxTokensMax),
      presentationMaxTokensMin: num(process.env.AI_PRESENTATION_MAX_TOKENS_MIN, AI_POLICY_DEFAULTS.presentationMaxTokensMin),
      presentationMaxTokensMax: num(process.env.AI_PRESENTATION_MAX_TOKENS_MAX, AI_POLICY_DEFAULTS.presentationMaxTokensMax),
      timeoutMinMs: num(process.env.AI_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.timeoutMinMs),
      timeoutMaxMs: num(process.env.AI_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.timeoutMaxMs),
      presentationTimeoutMinMs: num(process.env.AI_PRESENTATION_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.presentationTimeoutMinMs),
      presentationTimeoutMaxMs: num(process.env.AI_PRESENTATION_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.presentationTimeoutMaxMs),
      streamFirstTokenTimeoutMinMs: num(process.env.AI_STREAM_FIRST_TOKEN_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMinMs),
      streamFirstTokenTimeoutMaxMs: num(process.env.AI_STREAM_FIRST_TOKEN_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.streamFirstTokenTimeoutMaxMs),
      streamStallTimeoutMinMs: num(process.env.AI_STREAM_STALL_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.streamStallTimeoutMinMs),
      streamStallTimeoutMaxMs: num(process.env.AI_STREAM_STALL_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.streamStallTimeoutMaxMs),
      localFirstTokenTimeoutMs: num(process.env.AI_LOCAL_FIRST_TOKEN_TIMEOUT_MS, 45000),
      remoteFirstTokenTimeoutMs: num(process.env.AI_REMOTE_FIRST_TOKEN_TIMEOUT_MS, 10000),
      ollamaPresentationNumCtxMin: num(process.env.OLLAMA_PRESENTATION_NUM_CTX_MIN, 1024),
      ollamaPresentationNumCtxMax: num(process.env.OLLAMA_PRESENTATION_NUM_CTX_MAX, 8192),
      ollamaPresentationNumCtx: Math.min(
        num(process.env.OLLAMA_PRESENTATION_NUM_CTX_MAX, 8192),
        Math.max(num(process.env.OLLAMA_PRESENTATION_NUM_CTX_MIN, 1024), num(process.env.OLLAMA_PRESENTATION_NUM_CTX, 4096))
      ),
      understandingMaxTokens: num(process.env.AI_UNDERSTANDING_MAX_TOKENS, 150),
      formattingMaxTokens: num(process.env.AI_FORMATTING_MAX_TOKENS, 250),
      presentationMaxPromptChars: num(process.env.AI_PRESENTATION_MAX_PROMPT_CHARS, 12000),
      presentationQuestionMaxChars: num(process.env.AI_PRESENTATION_QUESTION_MAX_CHARS, 240),
      streamQuestionMaxChars: num(process.env.AI_STREAM_QUESTION_MAX_CHARS, 500),
      streamVerifiedReplyMaxChars: num(process.env.AI_STREAM_VERIFIED_REPLY_MAX_CHARS, 20000),
      maxTokens: num(process.env.AI_MAX_TOKENS, 800),
      verifierMaxTokens: num(process.env.AI_VERIFIER_MAX_TOKENS, 120),
      recommendationMaxTokens: num(process.env.AI_RECOMMENDATION_MAX_TOKENS, 500),
      understandingTimeoutMs: num(process.env.AI_UNDERSTANDING_TIMEOUT_MS, 1500)
    },
    understandingMode: ['off', 'advisory'].includes(String(process.env.AI_UNDERSTANDING_MODE || 'off').trim().toLowerCase()) ? String(process.env.AI_UNDERSTANDING_MODE || 'off').trim().toLowerCase() : 'off',
    questionUnderstandingAi: bool(process.env.QUESTION_UNDERSTANDING_AI),
    providers: {
      ollama: {
        baseUrl: String(process.env.OLLAMA_BASE_URL || DEFAULTS.OLLAMA_BASE_URL).replace(/\/$/, ''),
        model: String(process.env.OLLAMA_MODEL || DEFAULTS.OLLAMA_MODEL),
        apiKey: maskSecret(process.env.OLLAMA_API_KEY)
      },
      openai: { baseUrl: String(process.env.OPENAI_BASE_URL || DEFAULTS.OPENAI_BASE_URL).replace(/\/$/, ''), model: String(process.env.OPENAI_MODEL || DEFAULTS.OPENAI_MODEL), apiKey: maskSecret(process.env.OPENAI_API_KEY) },
      gemini: { baseUrl: String(process.env.GEMINI_BASE_URL || DEFAULTS.GEMINI_BASE_URL).replace(/\/$/, ''), model: String(process.env.GEMINI_MODEL || DEFAULTS.GEMINI_MODEL), apiKey: maskSecret(process.env.GEMINI_API_KEY) },
      groq: { baseUrl: String(process.env.GROQ_BASE_URL || DEFAULTS.GROQ_BASE_URL).replace(/\/$/, ''), model: String(process.env.GROQ_MODEL || DEFAULTS.GROQ_MODEL), apiKey: maskSecret(process.env.GROQ_API_KEY) },
      deepseek: { baseUrl: String(process.env.DEEPSEEK_BASE_URL || DEFAULTS.DEEPSEEK_BASE_URL).replace(/\/$/, ''), model: String(process.env.DEEPSEEK_MODEL || DEFAULTS.DEEPSEEK_MODEL), apiKey: maskSecret(process.env.DEEPSEEK_API_KEY) },
      compatible: { baseUrl: String(process.env.AI_COMPATIBLE_BASE_URL || '').replace(/\/$/, ''), model: String(process.env.AI_COMPATIBLE_MODEL || ''), apiKey: maskSecret(process.env.AI_COMPATIBLE_API_KEY) },
      local_gguf: {
        model: String(process.env.LOCAL_GGUF_MODEL_PATH || DEFAULTS.LOCAL_GGUF_MODEL_PATH),
        modelPath: String(process.env.LOCAL_GGUF_MODEL_PATH || DEFAULTS.LOCAL_GGUF_MODEL_PATH),
        apiKey: { configured: false, masked: '' }
      },
    }
  };
}

function getProviderApiKey(provider) {
  const map = {
    openai: 'OPENAI_API_KEY',
    gemini: 'GEMINI_API_KEY',
    groq: 'GROQ_API_KEY',
    deepseek: 'DEEPSEEK_API_KEY',
    compatible: 'AI_COMPATIBLE_API_KEY',
    ollama: 'OLLAMA_API_KEY'
  };
  return process.env[map[provider] || ''] || '';
}

function getProviderTarget(provider) {
  const p = sanitizeProviderName(provider);
  const c = getConfig();
  const table = {
    ollama: { baseUrl: c.providers.ollama.baseUrl, model: c.providers.ollama.model },
    local_gguf: { model: c.providers.local_gguf.model },
    openai: { baseUrl: c.providers.openai.baseUrl, model: c.providers.openai.model },
    groq: { baseUrl: c.providers.groq.baseUrl, model: c.providers.groq.model },
    deepseek: { baseUrl: c.providers.deepseek.baseUrl, model: c.providers.deepseek.model },
    compatible: { baseUrl: c.providers.compatible.baseUrl, model: c.providers.compatible.model }
  };
  if (table[p]) return table[p];
  throw new Error(`Unsupported provider: ${p}`);
}

function withTimeout(signalTimeoutMs) {
  const minTimeout = num(process.env.AI_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.timeoutMinMs);
  return AbortSignal.timeout(Math.max(minTimeout, signalTimeoutMs));
}

async function callOpenAICompatible(provider, prompt, options = {}) {
  const target = getProviderTarget(provider);
  if (!target.baseUrl) throw new Error(`${provider} base URL is not configured.`);
  if (!target.model) throw new Error(`${provider} model is not configured.`);
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) throw new Error(`${provider.toUpperCase()} API key is not configured.`);

  const response = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: target.model,
      messages: [
        { role: 'system', content: options.systemPrompt || 'You are a concise, accurate presentation assistant.' },
        { role: 'user', content: String(prompt || '') }
      ],
      temperature: options.temperature ?? getConfig().temperature,
      max_tokens: options.maxTokens ?? getConfig().maxTokens,
      stream: false
    }),
    signal: withTimeout(options.timeoutMs || getConfig().timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || `${provider} HTTP ${response.status}`);
  return String(data?.choices?.[0]?.message?.content || '').trim();
}

async function callGemini(prompt, options = {}) {
  const c = getConfig();
  const apiKey = getProviderApiKey('gemini');
  if (!apiKey) throw new Error('GEMINI API key is not configured.');
  const model = c.providers.gemini.model;
  const base = c.providers.gemini.baseUrl || DEFAULTS.GEMINI_BASE_URL;
  const response = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${options.systemPrompt ? options.systemPrompt + '\n\n' : ''}${String(prompt || '')}` }] }],
      generationConfig: {
        temperature: options.temperature ?? c.temperature,
        maxOutputTokens: options.maxTokens ?? c.maxTokens
      }
    }),
    signal: withTimeout(options.timeoutMs || c.timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || `Gemini HTTP ${response.status}`);
  return String(data?.candidates?.[0]?.content?.parts?.map(x => x?.text || '').join('') || '').trim();
}

async function callOllama(prompt, options = {}) {
  const c = getConfig();
  const url = `${c.providers.ollama.baseUrl.replace(/\/$/, '')}/api/generate`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: c.providers.ollama.model,
      prompt: `${options.systemPrompt ? options.systemPrompt + '\n\n' : ''}${String(prompt || '')}`,
      stream: false,
      keep_alive: options.keepAlive || '10m',
      options: {
        temperature: options.temperature ?? c.temperature,
        num_predict: options.maxTokens ?? c.maxTokens
      }
    }),
    signal: withTimeout(options.timeoutMs || c.timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Ollama HTTP ${response.status}`);
  return String(data?.response || '').trim();
}

async function generateText(prompt, options = {}) {
  const config = getConfig();
  const provider = sanitizeProviderName(options.provider || config.provider);
  switch (provider) {
    case 'gemini': return callGemini(prompt, options);
    case 'openai':
    case 'groq':
    case 'deepseek':
    case 'compatible': return callOpenAICompatible(provider, prompt, options);
    case 'ollama': return callOllama(prompt, options);
    case 'local_gguf': {
      const { generateWithLocalAI } = require('./localLlamaService');
      return generateWithLocalAI(String(prompt || ''), options);
    }
    default: throw new Error(`Unsupported AI provider: ${provider}`);
  }
}



async function* streamLines(readableStream) {
  if (!readableStream) return;
  const reader = readableStream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, idx).replace(/\r$/, '');
        buffer = buffer.slice(idx + 1);
        yield line;
      }
    }
    buffer += decoder.decode();
    if (buffer) yield buffer.replace(/\r$/, '');
  } finally {
    try { reader.releaseLock(); } catch (_) {}
  }
}

async function* streamOllama(prompt, options = {}) {
  const c = getConfig();
  const url = `${c.providers.ollama.baseUrl.replace(/\/$/, '')}/api/generate`;
  const controller = new AbortController();
  const externalSignal = options.signal;
  let externalAbortHandler;
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort(externalSignal.reason);
    else {
      externalAbortHandler = () => controller.abort(externalSignal.reason);
      externalSignal.addEventListener('abort', externalAbortHandler, { once: true });
    }
  }
  const timeoutMs = options.timeoutMs || c.timeoutMs;
  const timer = setTimeout(() => controller.abort(new Error(`Ollama request timeout after ${timeoutMs}ms`)), timeoutMs);
  try {
    const body = {
      model: c.providers.ollama.model,
      prompt: String(prompt || ''),
      stream: true,
      keep_alive: options.keepAlive || '10m',
      options: {
        temperature: options.temperature ?? c.temperature,
        num_predict: options.maxTokens ?? c.maxTokens,
        num_ctx: options.numCtx ?? c.policy.ollamaPresentationNumCtx
      }
    };
    if (options.systemPrompt) body.system = String(options.systemPrompt);

    const requestStarted = Date.now();
    console.log(`[AI Ollama] stream request model=${body.model} promptChars=${body.prompt.length} systemChars=${String(body.system || '').length}`);
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'accept': 'application/x-ndjson'
      },
      body: JSON.stringify(body),
      signal: controller.signal
    });
    console.log(`[AI Ollama] headers status=${response.status} elapsedMs=${Date.now() - requestStarted}`);
    if (!response.ok) {
      const errorBody = await response.text().catch(() => '');
      throw new Error(errorBody || `Ollama HTTP ${response.status}`);
    }

    for await (const line of streamLines(response.body)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let data;
      try { data = JSON.parse(trimmed); } catch (_) { continue; }
      if (data.error) throw new Error(String(data.error));
      const text = String(data.response || '');
      if (text) yield text;
      if (data.done === true) break;
    }
  } finally {
    clearTimeout(timer);
    if (externalSignal && externalAbortHandler) externalSignal.removeEventListener('abort', externalAbortHandler);
  }
}

async function* streamOpenAICompatible(provider, prompt, options = {}) {
  const target = getProviderTarget(provider);
  if (!target.baseUrl) throw new Error(`${provider} base URL is not configured.`);
  if (!target.model) throw new Error(`${provider} model is not configured.`);
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) throw new Error(`${provider.toUpperCase()} API key is not configured.`);
  const response = await fetch(`${target.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: target.model,
      messages: [
        { role: 'system', content: options.systemPrompt || 'You are a concise, accurate presentation assistant.' },
        { role: 'user', content: String(prompt || '') }
      ],
      temperature: options.temperature ?? getConfig().temperature,
      max_tokens: options.maxTokens ?? getConfig().maxTokens,
      stream: true
    }),
    signal: options.signal || withTimeout(options.timeoutMs || getConfig().timeoutMs)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error?.message || `${provider} HTTP ${response.status}`);
  }
  for await (const line of streamLines(response.body)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (payload === '[DONE]') break;
    let data;
    try { data = JSON.parse(payload); } catch (_) { continue; }
    const text = String(data?.choices?.[0]?.delta?.content || '');
    if (text) yield text;
  }
}

async function* streamGemini(prompt, options = {}) {
  const c = getConfig();
  const apiKey = getProviderApiKey('gemini');
  if (!apiKey) throw new Error('GEMINI API key is not configured.');
  const model = c.providers.gemini.model;
  const base = c.providers.gemini.baseUrl || DEFAULTS.GEMINI_BASE_URL;
  const response = await fetch(`${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: `${options.systemPrompt ? options.systemPrompt + '\n\n' : ''}${String(prompt || '')}` }] }],
      generationConfig: {
        temperature: options.temperature ?? c.temperature,
        maxOutputTokens: options.maxTokens ?? c.maxTokens
      }
    }),
    signal: options.signal || withTimeout(options.timeoutMs || c.timeoutMs)
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body?.error?.message || `Gemini HTTP ${response.status}`);
  }
  for await (const line of streamLines(response.body)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload) continue;
    let data;
    try { data = JSON.parse(payload); } catch (_) { continue; }
    const text = String(data?.candidates?.[0]?.content?.parts?.map(x => x?.text || '').join('') || '');
    if (text) yield text;
  }
}

async function* streamText(prompt, options = {}) {
  const config = getConfig();
  const provider = sanitizeProviderName(options.provider || config.provider);
  switch (provider) {
    case 'local_gguf': {
      const { streamFormatWithAI } = require('./localLlamaService');
      yield* streamFormatWithAI(options.userQuestion || '', options.evidence || {}, options);
      return;
    }
    case 'ollama':
      yield* streamOllama(prompt, options);
      return;
    case 'gemini':
      yield* streamGemini(prompt, options);
      return;
    case 'openai':
    case 'groq':
    case 'deepseek':
    case 'compatible':
      yield* streamOpenAICompatible(provider, prompt, options);
      return;
    default:
      throw new Error(`Unsupported AI provider: ${provider}`);
  }
}

function firstText(value, max = 320) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function compactValue(value, maxItems = 6, itemMax = 180) {
  if (value == null) return undefined;
  if (Array.isArray(value)) return value.slice(0, maxItems).map(v => firstText(v, itemMax)).filter(Boolean);
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return firstText(value, itemMax);
  return undefined;
}

function inferPresentationScope(question) {
  const q = String(question || '').toLowerCase();
  if (/\b(eligib|eligible|pātr|पात्र|पात्रता)\b/.test(q)) return 'eligibility';
  if (/\b(document|documents|paper|papers|proof|दस्तावेज|कागजात|कागज़ात)\b/.test(q)) return 'documents';
  if (/\b(process|apply|application|apply kaha|apply where|कैसे आवेदन|आवेदन|प्रक्रिया|अप्लाई)\b/.test(q)) return 'process';
  if (/\b(subsidy|loan|funding|benefit|benefits|fayda|फायदा|लाभ|पैसा|money|amount|कितना)\b/.test(q)) return 'benefits';
  return 'overview';
}

function compactScalar(value, max = 220) {
  if (value == null) return undefined;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'string') return firstText(value, max);
  return undefined;
}

function compactArray(value, maxItems = 6, itemMax = 220) {
  if (!Array.isArray(value)) return undefined;
  const out = value.map(v => compactScalar(v, itemMax)).filter(v => v !== undefined && v !== '');
  return out.length ? out.slice(0, maxItems) : undefined;
}

function buildCompactPresentationEvidence(evidence, question = '') {
  if (!evidence || typeof evidence !== 'object') return {};
  const src = evidence.scheme && typeof evidence.scheme === 'object' ? evidence.scheme : evidence;
  const scope = inferPresentationScope(question);
  const compact = {};

  const baseKeys = [
    'id', 'name', 'name_hi', 'record_type', 'category', 'category_hi',
    'description', 'description_hi', 'max_limit', 'max_limit_value',
    'official_portal', 'application_portal', 'government_level',
    'implementing_agency', 'objective_why', 'last_updated', 'status'
  ];
  for (const key of baseKeys) {
    const v = compactScalar(src[key], key.includes('portal') ? 300 : 260);
    if (v !== undefined && v !== '') compact[key] = v;
  }

  if (scope === 'eligibility' || scope === 'overview') {
    const v = compactArray(src.eligibility || src.eligibility_hi, 6, 220);
    if (v) compact.eligibility = v;
  }
  if (scope === 'benefits' || scope === 'overview') {
    const v = compactArray(src.benefits || src.benefits_hi, 6, 260);
    if (v) compact.benefits = v;
  }
  if (scope === 'documents') {
    const v = compactArray(src.required_documents || src.documents, 8, 220);
    if (v) compact.documents = v;
  }
  if (scope === 'process') {
    const process = compactScalar(src.application_process || src.process, 900);
    if (process) compact.process = process;
    const channels = compactArray(src.application_channels, 4, 220);
    if (channels) compact.application_channels = channels;
  }

  return compact;
}

function presentationLimits(options = {}) {
  const c = getConfig();
  return {
    timeoutMs: options.timeoutMs || c.presentationTimeoutMs,
    maxTokens: Math.min(c.policy.presentationMaxTokensMax, Math.max(c.policy.presentationMaxTokensMin, c.presentationMaxTokens)),
    temperature: c.presentationTemperature,
    numCtx: Math.min(c.policy.ollamaPresentationNumCtxMax, Math.max(c.policy.ollamaPresentationNumCtxMin, c.policy.ollamaPresentationNumCtx))
  };
}



function isRefusalOrMetaPresentation(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!s) return true;
  const patterns = [
    /\bi (?:can'?t|cannot|am unable to|won'?t)\b/,
    /\bi do not have enough information\b/,
    /\bi'?m sorry[, ]/,
    /\bi apologize[, ]/,
    /\bas an ai\b/,
    /\bhere (?:is|are) (?:a|the|some) (?:concise|simple|short)?\s*(?:explanation|answer|details)\b/,
    /^(?:here(?:'|’)?s|here is|sure)[,:]?\s+(?:the|a)?\s*(?:rewritten|polished|revised)\b/i,
    /^(?:i hope|hope this) (?:rewritten|polished|response|answer)\b/i,
    /\b(?:rewritten|polished) (?:version|response|answer)\s*(?:is|:)/i
  ];
  return patterns.some(re => re.test(s));
}



function extractAcronymExpansions(text) {
  const map = new Map();
  const s = String(text || '');
  const re = /\b([A-Z][A-Z0-9]{1,7})\b\s*\(([^)\n]{2,120})\)/g;
  let m;
  while ((m = re.exec(s))) map.set(m[1].toUpperCase(), m[2].trim().replace(/\s+/g, ' '));
  return map;
}

function extractReverseAcronymExpansions(text) {
  const map = new Map();
  const s = String(text || '');
  const re = /\b([A-Z][A-Za-z'’\-]+(?:\s+(?:and|of|the|[A-Z][A-Za-z'’\-]+)){1,10})\s*\(([A-Z][A-Z0-9]{1,7})\)/g;
  let m;
  while ((m = re.exec(s))) map.set(m[2].toUpperCase(), m[1].trim().replace(/\s+/g, ' '));
  return map;
}

// A Devanagari rendering of an acronym (for example PMEGP -> पीएमईजीपी)
// is a transliteration, not automatically an unsupported expansion.
// Unsupported acronym expansions remain blocked by the explicit English and
// reverse-expansion checks below.

const DEVANAGARI_LETTER_NAMES = {
  A: ['ए', 'अ'], B: ['बी', 'बि', 'ब'], C: ['सी', 'सि', 'स'], D: ['डी', 'डि', 'ड'],
  E: ['ई', 'इ'], F: ['एफ', 'फ'], G: ['जी', 'गि', 'ग'], H: ['एच', 'ह'],
  I: ['आई', 'आइ', 'ई', 'इ'], J: ['जे', 'ज'], K: ['के', 'कि', 'की', 'क'],
  L: ['एल', 'ल'], M: ['एम', 'म'], N: ['एन', 'न'], O: ['ओ', 'ऑ'],
  P: ['पी', 'पि', 'प'], Q: ['क्यू', 'कू', 'क्यु', 'कु'], R: ['आर', 'र'],
  S: ['एस', 'स', 'सि'], T: ['टी', 'टि', 'ट'], U: ['यू', 'उ'], V: ['वी', 'वि', 'व'],
  W: ['डब्ल्यू', 'डब्लू', 'डबल्यू'], X: ['एक्स'], Y: ['वाई', 'वाइ', 'य'], Z: ['ज़ेड', 'जेड', 'जि', 'ज']
};
function normalizeDevanagariForAcronym(text) {
  return String(text || '').normalize('NFC').replace(/[\s\-_.:;|,!?()[\]{}'"`\/\\]/g, '');
}
function looksLikeDevanagariAcronym(text, acronym) {
  const a = String(acronym || '').toUpperCase();
  if (a.length < 4 || !/^[A-Z0-9]+$/.test(a)) return false;
  const parts = [];
  for (const ch of a) {
    const variants = DEVANAGARI_LETTER_NAMES[ch];
    if (!variants) return false;
    parts.push(`(?:${variants.join('|')})`);
  }
  return new RegExp(parts.join(''), 'u').test(normalizeDevanagariForAcronym(text));
}

function normalizeAcronymExpansionForComparison(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an)\s+/i, '')
    .toLowerCase();
}

function authoritativeFieldContainsExpansion(src, expansion) {
  const candidate = normalizeAcronymExpansionForComparison(expansion)
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ')
    .trim();
  if (!candidate) return false;

  const fields = [
    src?.name,
    src?.name_hi,
    src?.title,
    src?.title_hi
  ].filter(v => typeof v === 'string' && v.trim());

  return fields.some(value => {
    const normalized = normalizeAcronymExpansionForComparison(value)
      .replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ')
      .trim();
    return normalized.includes(candidate);
  });
}


function hasPresentationProtocolLeak(text) {
  return /(?:PRESENTATION_INSTRUCTION(?:_BEGIN|_END)?|VERIFIED_ANSWER(?:_BEGIN|_END)?|PROTECTED_FACTS(?:_BEGIN|_END)?|OUTPUT_RULE\s*:|TASK_TYPE\s*:|USER REQUEST\s*:|PRESENTATION REQUEST\s*:|SOURCE_START|SOURCE_END|FINAL OUTPUT\s*:|PROTECTED\s*:)/i.test(String(text || ''));
}

function normalizeProtectedPresentation(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function validateProtectedSchemeIdentity(text, src) {
  const officialName = typeof src?.name === 'string' ? src.name.trim()
    : (typeof src?.title === 'string' ? src.title.trim() : '');
  const officialNameHi = typeof src?.name_hi === 'string' ? src.name_hi.trim()
    : (typeof src?.title_hi === 'string' ? src.title_hi.trim() : '');

  if (!officialName && !officialNameHi) return { ok: true, reason: 'ok' };

  const output = normalizeProtectedPresentation(text);
  const candidates = [];
  if (officialName) {
    candidates.push(normalizeProtectedPresentation(officialName));
    candidates.push(normalizeProtectedPresentation(
      officialName.replace(/\s*\([A-Z][A-Z0-9]{1,7}\)\s*$/i, '')
    ));
  }
  if (officialNameHi) candidates.push(normalizeProtectedPresentation(officialNameHi));

  return candidates.some(c => c && output.includes(c))
    ? { ok: true, reason: 'ok' }
    : { ok: false, reason: 'missing_protected_field:scheme_name' };
}

function validatePresentationText(output, evidence) {
  const text = String(output || '').trim();
  if (hasPresentationProtocolLeak(text)) return { ok: false, reason: 'internal_control_text_leak' };
  if (!text) return { ok: false, reason: 'empty' };
  if (isRefusalOrMetaPresentation(text)) return { ok: false, reason: 'refusal_or_meta_response' };
  if (text.length > 5000) return { ok: false, reason: 'too_long' };

  const src = evidence && typeof evidence === 'object'
    ? (evidence.scheme && typeof evidence.scheme === 'object' ? evidence.scheme : evidence)
    : {};
  const evidenceRaw = JSON.stringify(buildCompactPresentationEvidence(src)).replace(/\s+/g, ' ');
  const evidenceText = evidenceRaw.toLowerCase();
  const evidenceAcronyms = new Set((evidenceRaw.match(/\b[A-Z][A-Z0-9]{1,7}\b/g) || []).map(x => x.toUpperCase()));
  // Mixed-script corruption is checked token-by-token below. Do not use a
  // substring-level Devanagari/Latin regex here because valid protected
  // acronyms can be adjacent to Devanagari punctuation such as 'PMEGP।'.

  // 1) Explicit acronym expansion: only allow an expansion already present in
  // the authoritative verified answer/canonical scheme name.
  const verifiedReply = String(evidence?.__verifiedReply || evidence?.verifiedReply || evidence?.reply || '');
  const canonicalName = String(src?.name || src?.title || '').trim();
  const authoritativeText = `${canonicalName} ${verifiedReply}`;
  const normalizePhrase = value => String(value || '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:the|a|an)\s+/i, '')
    .toLowerCase();
  const sourcePhraseHas = phrase => normalizePhrase(authoritativeText).includes(normalizePhrase(phrase));

  const forward = /\b([A-Z][A-Z0-9]{1,7})\b\s*\(([^)\n]{2,180})\)/g;
  let fm;
  while ((fm = forward.exec(text))) {
    const acro = fm[1].toUpperCase();
    const expansion = String(fm[2] || '').trim();
    if (!evidenceAcronyms.has(acro) || !/[A-Za-z]/.test(expansion)) continue;
    if (!sourcePhraseHas(expansion)) return { ok: false, reason: `unsupported_acronym_expansion:${acro}` };
  }

  const reverse = /\b([A-Z][A-Za-z'’\-]+(?:\s+(?:and|of|the|[A-Z][A-Za-z'’\-]+)){1,12})\s*\(([A-Z][A-Z0-9]{1,7})\)/g;
  let rm;
  while ((rm = reverse.exec(text))) {
    const expansion = String(rm[1] || '').replace(/\s+/g, ' ').trim();
    const acro = rm[2].toUpperCase();
    if (!evidenceAcronyms.has(acro)) continue;
    const canonical = normalizePhrase(canonicalName)
      .replace(new RegExp('\\s*\\(' + acro + '\\)\\s*$', 'i'), '')
      .trim();
    const verified = normalizePhrase(verifiedReply);
    const candidate = normalizePhrase(expansion);
    if (canonical !== candidate && !verified.includes(candidate)) {
      return { ok: false, reason: `unsupported_acronym_expansion:${acro}` };
    }
  }

  // 2) Block malformed mixed-script renderings of known acronyms such as कVIC.
  const knownAcronyms = Array.from(evidenceAcronyms).filter(a => a.length >= 3);
  const tokensMixed = text.match(/[^\s,.;:!?()[\]{}]+/g) || [];
  for (const rawToken of tokensMixed) {
    // Strip Unicode punctuation/symbols before checking for mixed-script
    // corruption. This keeps valid forms such as `PMEGP।` from looking like
    // a mixed-script token while still rejecting actual forms such as `कVIC`.
    const token = rawToken.replace(/[\p{P}\p{S}]/gu, '');
    if (!/[\u0900-\u097F]/.test(token) || !/[A-Za-z]/.test(token)) continue;
    const upper = token.toUpperCase();
    const latinOnly = (token.match(/[A-Za-z]/g) || []).join('').toUpperCase();
    const editDistanceAtMostOne = (a, b) => {
      if (Math.abs(a.length - b.length) > 1) return false;
      let i = 0; let j = 0; let edits = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i += 1; j += 1; continue; }
        edits += 1;
        if (edits > 1) return false;
        if (a.length > b.length) i += 1;
        else if (b.length > a.length) j += 1;
        else { i += 1; j += 1; }
      }
      edits += (a.length - i) + (b.length - j);
      return edits <= 1;
    };
    // A token mixing Devanagari and Latin text is malformed when its Latin
    // letters plausibly form a protected acronym with one character altered,
    // inserted or omitted (for example `कVIC` / `PMईGP`). Plain protected
    // acronyms such as `PMEGP।` are excluded because punctuation is stripped
    // above and therefore remain Latin-only.
    if (knownAcronyms.some(acro =>
      upper.includes(acro) || (latinOnly.length >= 3 && editDistanceAtMostOne(latinOnly, acro))
    )) {
      return { ok: false, reason: 'malformed_mixed_script_acronym' };
    }
  }


  // 3) If an implementation/agency statement is made, preserve the
  // exact authoritative agency value. English and Hindi claim vocabulary are supported.
  if (typeof src?.implementing_agency === 'string' && src.implementing_agency.trim()) {
    const agency = src.implementing_agency.trim();
    const agencyMentioned =
      /\b(?:implemented|implemented by|operated|operated by|run by|managed by|nodal agency|implementing agency|agency)\b/i.test(text)
      || /(?:लागू|लागू किया|कार्यान्वित|कार्यान्वयन|संचालित|संचालन|नोडल एजेंसी|कार्यान्वयन एजेंसी|एजेंसी|के द्वारा|द्वारा)/i.test(text);

    if (agencyMentioned) {
      const normalizedText = normalizeProtectedPresentation(text);
      const normalizedAgency = normalizeProtectedPresentation(agency);
      if (!normalizedText.includes(normalizedAgency)) {
        const acronym =
          agency.match(/\(([A-Z][A-Z0-9]{1,7})\)\s*$/)?.[1]
          || agency.match(/\b([A-Z][A-Z0-9]{1,7})\b$/)?.[1]
          || null;
        if (!acronym || !new RegExp(`\\b${acronym}\\b`, 'i').test(text)) {
          return { ok: false, reason: 'missing_protected_field:implementing_agency' };
        }
      }
    }
  }
  // 4) Block any new numeric, percentage, or URL token not already present
  // in authoritative evidence. This also blocks derived currency conversions.
  const tokens = text.match(/(?:₹\s*[\d,.]+|\b\d+(?:\.\d+)?%?|https?:\/\/[^\s)]+|\b\d+(?:\.\d+)?\b)/gi) || [];
  const normalizedEvidence = evidenceText.replace(/\s+/g, '').toLowerCase();
  for (const token of tokens) {
    const normalized = token.replace(/\s+/g, '').toLowerCase();
    if (!normalizedEvidence.includes(normalized)) {
      return { ok: false, reason: `unsupported_numeric_or_url:${token}` };
    }
  }

  return { ok: true, reason: 'ok' };
}

function buildPresentationSystemPrompt(language) {
  return [
    'You are the presentation layer of a deterministic government-scheme assistant.',
    'FACTS ARE LOCKED: the verified answer supplied in the user message is the only factual source. Never use outside knowledge.',
    'USER INSTRUCTIONS CONTROL ONLY PRESENTATION: obey requested language, length and scope; they do not authorize new facts or changes to verified facts.',
    'Never switch to English when Hindi is requested; use the requested presentation language except for protected official names, acronyms and URLs.',
    'Do not summarize by omission when the user did not request a shorter answer; preserve the substantive verified content.',
    'LANGUAGE-ONLY FOLLOW-UP: change only the presentation language and do not repeat the entire detailed scheme card when the user is only asking for a language change.',
    'For Hindi/Hinglish, translate or simplify ordinary explanatory prose only. Keep official scheme names, implementing agencies, acronyms, URLs, numbers, percentages, dates, limits, eligibility and calculation results exactly as verified.',
    'You may shorten or reorganize verified content when requested, but never change its meaning and never invent omitted details.',
    'Never calculate, infer, guess, convert currency, estimate interest/repayment, rename an agency, expand an acronym, add an example, or add background knowledge.',
    'Return only the final user-facing answer. Do not mention prompts, instructions, evidence, validation, or being an AI.',
    `OUTPUT LANGUAGE: ${language}.`
  ].join(' ');
}

function buildModelSafePresentationPrompt(question, evidence) {
  const request = detectPresentationRequest(question, evidence);
  const verifiedReply = String(evidence?.__verifiedReply || evidence?.verifiedReply || evidence?.reply || '').trim();
  const protectedFacts = buildCompactPresentationEvidence(evidence, question);
  const protectedSubset = {
    name: protectedFacts.name,
    name_hi: protectedFacts.name_hi,
    implementing_agency: protectedFacts.implementing_agency,
    max_limit: protectedFacts.max_limit,
    government_level: protectedFacts.government_level
  };

  Object.keys(protectedSubset).forEach(key => {
    if (protectedSubset[key] === undefined || protectedSubset[key] === null || protectedSubset[key] === '') delete protectedSubset[key];
  });

  return [
    `User request: ${firstText(question, getConfig().policy.presentationQuestionMaxChars)}`,
    `Requested language: ${request.language}.`,
    `Requested length: ${request.length}.`,
    `Requested scope: ${request.scope}.`,
    'Use only the verified answer below.',
    'Change presentation only. Do not add facts or alter protected facts.',
    'VERIFIED ANSWER:',
    verifiedReply.slice(0, getConfig().policy.presentationMaxPromptChars),
    'PROTECTED FACTS:',
    JSON.stringify(protectedSubset),
    'Return only the answer.'
  ].join('\n');
}

function buildDeterministicPresentationFallback(question, evidence = {}) {
  const src = evidence?.scheme && typeof evidence.scheme === 'object' ? evidence.scheme : evidence;
  const language = detectPresentationLanguage(question, evidence).toLowerCase();
  const officialName = String(src?.name || src?.title || src?.name_hi || src?.title_hi || '').trim();
  const officialNameHi = String(src?.name_hi || src?.title_hi || '').trim();
  const agency = String(src?.implementing_agency || '').trim();
  const maxLimit = String(src?.max_limit || '').trim();
  const description = String(src?.description || src?.description_hi || '').trim();
  const verifiedReply = String(evidence?.__verifiedReply || evidence?.verifiedReply || evidence?.reply || '').trim();

  if (verifiedReply && (!language || language === 'english' || language === 'natural hinglish')) return verifiedReply;

  if (language === 'hindi') {
    const parts = [];
    if (officialNameHi) parts.push(officialNameHi);
    else if (officialName) {
      const acronym = officialName.match(/\(([A-Z][A-Z0-9]{1,7})\)\s*$/)?.[1] || officialName.match(/\b([A-Z][A-Z0-9]{3,7})\b/)?.[1];
      if (acronym) parts.push(acronym);
      else parts.push(officialName);
    }
    // In Hindi fallback, do not copy English explanatory prose merely to make
    // the answer longer. Preserve protected agency/limit facts verbatim and
    // surround them with minimal Hindi framing. This keeps the fallback both
    // source-faithful and language-safe when Hindi source fields are absent.
    if (agency) parts.push(`कार्यान्वयन एजेंसी: ${agency}`);
    if (maxLimit) parts.push(`अधिकतम सीमा: ${maxLimit}`);
    return parts.join('। ').replace(/।+/g, '।').trim() || verifiedReply || officialNameHi || officialName || 'सत्यापित जानकारी उपलब्ध है।';
  }

  const parts = [];
  if (officialName) parts.push(officialName);
  if (description) parts.push(description);
  if (agency) parts.push(`Implementing agency: ${agency}`);
  if (maxLimit) parts.push(`Maximum limit: ${maxLimit}`);
  return parts.join(' ').trim() || verifiedReply || 'Verified information is available.';
}

async function* guardedPresentationStream(iterator, question, evidence) {
  let generated = '';
  try {
    for await (const token of iterator) if (token) generated += String(token);
    const grounding = validatePresentationText(generated, evidence);
    const language = validatePresentationLanguage(generated, evidence);
    if (generated.trim() && grounding.ok && language.ok) { yield generated; return; }
  } catch (_) {
    // Provider failure is handled below by the deterministic verified fallback.
  }
  const fallback = buildDeterministicPresentationFallback(question, evidence);
  const fallbackGrounding = validatePresentationText(fallback, evidence);
  const fallbackLanguage = validatePresentationLanguage(fallback, evidence);
  if (!fallbackGrounding.ok || !fallbackLanguage.ok) {
    throw new Error(`AI presentation fallback validation failed: ${fallbackGrounding.reason}/${fallbackLanguage.reason}`);
  }
  yield fallback;
}

async function streamVerifiedResponse(question, evidence, options = {}) {
  const started = Date.now();
  const provider = sanitizeProviderName(options.provider || getConfig().provider);
  const limits = presentationLimits(options);
  const language = detectPresentationLanguage(question, evidence);
  const systemPrompt = buildPresentationSystemPrompt(language);
  const prompt = buildModelSafePresentationPrompt(question, evidence);
  const rawIterator = streamText(prompt, {
    ...options,
    provider,
    systemPrompt,
    timeoutMs: limits.timeoutMs,
    maxTokens: limits.maxTokens,
    temperature: limits.temperature,
    numCtx: limits.numCtx,
    userQuestion: question,
    evidence
  });
  return { iterator: guardedPresentationStream(rawIterator, question, evidence), provider, model: getConfig().providers[provider]?.model || null, started, limits };
}


function detectPresentationRequest(question, evidence = {}) {
  const q = String(question || '').trim().toLowerCase();
  const explicit = String(evidence?.__userLanguage || '').trim().toLowerCase();
  let language = explicit === 'hi' ? 'Hindi' : explicit === 'en' ? 'English' : explicit === 'hinglish' ? 'natural Hinglish' : '';
  if (!language) {
    if (/[\u0900-\u097f]/.test(q)) language = 'Hindi';
    else if (/\b(kya|hai|mein|me|ka|ki|ke|ko|kitna|kaise|samjhao|batao|chahiye|milega|yojana|subsidy|loan)\b/.test(q)) language = 'natural Hinglish';
    else language = 'English';
  }
  if (/(?:\bhindi\b|हिंदी|देवनागरी)/i.test(q)) language = 'Hindi';
  else if (/(?:\benglish\b|इंग्लिश)/i.test(q)) language = 'English';

  const short = /\b(?:short|brief|concise|summary|summarize|one[- ]line|in one line)\b|संक्षेप|संक्षिप्त|छोटा|एक लाइन/.test(q);
  const detailed = /\b(?:detail|detailed|full detail|in detail|explain fully)\b|विस्तार|विस्तार से|पूरी जानकारी|डिटेल/.test(q);
  const requestedOnly = /\b(?:only|just|sirf|बस|केवल)\b|सिर्फ|केवल/.test(q);
  const length = short ? 'short' : detailed ? 'detailed' : 'normal';
  const instruction = [
    `Language: ${language}.`,
    length === 'short' ? 'Length: concise; retain only facts needed for the request and do not alter meaning.' : length === 'detailed' ? 'Length: detailed; organize only verified facts and do not add new information.' : 'Length: natural; be clear without unnecessary repetition.',
    requestedOnly ? 'Scope: answer only the specifically requested item(s).' : 'Scope: answer the current request from the verified answer only.',
    'Presentation may change ordinary explanatory prose, but protected factual content must remain verified.'
  ].join(' ');
  return { language, length, scope: requestedOnly ? 'requested-only' : 'current-request', instruction };
}

function detectPresentationLanguage(question, evidence) {
  return detectPresentationRequest(question, evidence).language;
}


function buildPresentationPrompt(question, evidence) {
  const compact = buildCompactPresentationEvidence(evidence, question);
  const verifiedReply = String(evidence?.__verifiedReply || evidence?.verifiedReply || evidence?.reply || '').trim();
  const request = detectPresentationRequest(question, evidence);

  const protectedFacts = {
    scheme_name: compact.name || compact.name_hi,
    implementing_agency: compact.implementing_agency,
    max_limit: compact.max_limit,
    government_level: compact.government_level
  };
  Object.keys(protectedFacts).forEach(key => {
    if (protectedFacts[key] === undefined || protectedFacts[key] === null || protectedFacts[key] === '') delete protectedFacts[key];
  });

  return [
    'TASK_TYPE: PRESENTATION_ONLY',
    'PRESENTATION_INSTRUCTION_BEGIN',
    JSON.stringify({
      language: request.language,
      length: request.length,
      scope: request.scope
    }),
    'PRESENTATION_INSTRUCTION_END',
    'VERIFIED_ANSWER_BEGIN',
    verifiedReply.slice(0, getConfig().policy.presentationMaxPromptChars),
    'VERIFIED_ANSWER_END',
    'PROTECTED_FACTS_BEGIN',
    JSON.stringify(protectedFacts),
    'PROTECTED_FACTS_END',
    'OUTPUT_RULE: Transform only the verified answer according to the presentation instruction. Do not answer from general knowledge. Do not summarize by omission unless a short answer is explicitly requested. For language-only requests, change only language and do not repeat the entire detailed scheme card. Expand acronyms only when the expansion is explicitly present in the verified answer or protected facts; otherwise do not expand acronyms or invent meanings.'
  ].join('\n');
}



function buildPresentationSummary(question, evidence) {
  return buildPresentationPrompt(question, evidence);
}

async function formatVerifiedResponse(question, evidence, options = {}) {
  const limits = presentationLimits(options);
  const language = detectPresentationLanguage(question, evidence);
  const systemPrompt = buildPresentationSystemPrompt(language);
  const result = await generateText(
    buildModelSafePresentationPrompt(question, evidence),
    {
      ...options,
      systemPrompt,
      timeoutMs: limits.timeoutMs,
      maxTokens: limits.maxTokens,
      temperature: limits.temperature,
      numCtx: limits.numCtx
    }
  );

  const groundingCheck = validatePresentationText(result, evidence);
  if (!groundingCheck.ok) {
    throw new Error(`AI presentation grounding validation failed: ${groundingCheck.reason}`);
  }

  const languageCheck = validatePresentationLanguage(result, evidence);
  if (!languageCheck.ok) {
    throw new Error(`AI presentation language validation failed: ${languageCheck.reason}`);
  }

  return result;
}


function validatePresentationLanguage(text, evidence = {}) {
  const value = String(text || '').trim();
  const requested = detectPresentationLanguage('', evidence).toLowerCase();
  if (!value) return { ok: false, reason: 'empty' };

  // Ignore protected Latin-script material when judging the natural-language mix.
  const languageProbe = value
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\b[A-Z][A-Z0-9]{1,10}\b/g, ' ')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:lakh|crore|%)?\b/gi, ' ')
    .replace(/[0-9]/g, ' ')
    .replace(/[_*`#|()[\]{}:;.,!?/%$₹€£¥\/\\-]/g, ' ');

  if (requested === 'hindi') {
    const devanagari = (languageProbe.match(/[\u0900-\u097F]/g) || []).length;
    const latin = (languageProbe.match(/[A-Za-z]/g) || []).length;
    if (devanagari < 12 || devanagari * 2 < Math.max(1, latin)) {
      return { ok: false, reason: 'language_mismatch_hindi' };
    }
  }

  if (requested === 'english') {
    const devanagari = (languageProbe.match(/[\u0900-\u097F]/g) || []).length;
    const latin = (languageProbe.match(/[A-Za-z]/g) || []).length;
    if (devanagari > 8 && devanagari >= latin) {
      return { ok: false, reason: 'language_mismatch_english' };
    }
  }

  return { ok: true, reason: 'ok' };
}

function sanitizeEnvValue(value) {
  return String(value ?? '').replace(/[\r\n]/g, ' ').trim();
}

function updateEnvText(existingText, updates) {
  const input = String(existingText || '').replace(/\r\n/g, '\n');
  const lines = input ? input.split('\n') : [];
  const seen = new Set();
  const output = lines.map(line => {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=.*$/);
    if (!m) return line;
    const key = m[1];
    if (!Object.prototype.hasOwnProperty.call(updates, key)) return line;
    seen.add(key);
    return `${key}=${sanitizeEnvValue(updates[key])}`;
  });
  for (const [key, value] of Object.entries(updates)) {
    if (!seen.has(key)) output.push(`${key}=${sanitizeEnvValue(value)}`);
  }
  return `${output.join('\n').replace(/\n+$/,'')}\n`;
}

function saveConfig(input) {
  ensureEnvFile();
  const safe = input && typeof input === 'object' ? input : {};
  const updates = {};
  const allowed = new Set(MANAGED_KEYS);
  for (const [key, value] of Object.entries(safe)) {
    if (!allowed.has(key)) continue;
    if (key.endsWith('_API_KEY') && value === undefined) continue;
    updates[key] = sanitizeEnvValue(value);
  }

  const mode = ['off', 'shadow', 'presentation'].includes(String(updates.AI_MODE || process.env.AI_MODE || '').toLowerCase())
    ? String(updates.AI_MODE || process.env.AI_MODE || '').toLowerCase()
    : 'off';
  updates.AI_MODE = mode;
  updates.AI_ENABLED = mode === 'off' ? 'false' : 'true';
  updates.AI_PRESENTATION_MODE = mode === 'presentation' ? 'safe' : 'off';
  updates.AI_PRESENTATION_ONLY = 'true';
  updates.AI_ALLOW_CALCULATION = 'false';
  updates.AI_ALLOW_SCHEME_SELECTION = 'false';
  updates.AI_ALLOW_FACT_GENERATION = 'false';
  updates.AI_FALLBACK_TO_DETERMINISTIC = bool(updates.AI_FALLBACK_TO_DETERMINISTIC ?? process.env.AI_FALLBACK_TO_DETERMINISTIC, true) ? 'true' : 'false';

  fs.mkdirSync(ENV_BACKUP_DIR, { recursive: true });
  if (fs.existsSync(ENV_PATH)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.copyFileSync(ENV_PATH, path.join(ENV_BACKUP_DIR, `.env.before-${stamp}.bak`));
  }

  const existingText = fs.existsSync(ENV_PATH) ? fs.readFileSync(ENV_PATH, 'utf8') : '';
  const updatedText = updateEnvText(existingText, updates);
  const tmp = `${ENV_PATH}.tmp-${crypto.randomUUID()}`;
  fs.writeFileSync(tmp, updatedText, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmp, ENV_PATH);
  reloadManagedEnv();
  return getConfig();
}

function removeApiKey(provider) {
  const map = {
    openai: 'OPENAI_API_KEY', gemini: 'GEMINI_API_KEY', groq: 'GROQ_API_KEY',
    deepseek: 'DEEPSEEK_API_KEY', compatible: 'AI_COMPATIBLE_API_KEY', ollama: 'OLLAMA_API_KEY'
  };
  const key = map[sanitizeProviderName(provider)];
  if (!key) throw new Error('Unsupported provider for key removal.');
  return saveConfig({ [key]: '' });
}

async function warmupOllama(options = {}) {
  const c = getConfig();
  const baseUrl = c.providers.ollama.baseUrl.replace(/\/$/, '');
  const model = c.providers.ollama.model;
  if (!model || !baseUrl) throw new Error('Ollama base URL/model is not configured.');
  const timeoutMinMs = num(process.env.OLLAMA_WARMUP_TIMEOUT_MIN_MS, 5000);
  const timeoutMaxMs = num(process.env.OLLAMA_WARMUP_TIMEOUT_MAX_MS, 60000);
  const timeoutMs = Math.max(timeoutMinMs, Math.min(timeoutMaxMs, Number(options.timeoutMs || process.env.OLLAMA_WARMUP_TIMEOUT_MS || 30000)));
  const keepAlive = String(options.keepAlive || process.env.OLLAMA_KEEP_ALIVE || '30m');
  const started = Date.now();
  const response = await fetch(`${baseUrl}/api/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: 'Reply with OK.',
      stream: false,
      keep_alive: keepAlive,
      options: { temperature: 0, num_predict: 1, num_ctx: 256 }
    }),
    signal: withTimeout(timeoutMs)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Ollama warmup HTTP ${response.status}`);
  return { ok: Boolean(data), model, latencyMs: Date.now() - started, keepAlive };
}


async function warmupLocalGGUF(options = {}) {
  const { initLocalAI, getLocalAIStatus } = require('./localLlamaService');
  const started = Date.now();
  const ok = await initLocalAI();
  const status = getLocalAIStatus();
  if (!ok) throw new Error(status.error || 'Local GGUF preload failed');
  return { ok: true, model: status.modelPath, latencyMs: Date.now() - started, loaded: status.loaded };
}

async function releaseLocalGGUF() {
  const { shutdownLocalAI } = require('./localLlamaService');
  return shutdownLocalAI();
}

async function testProvider(provider, prompt = 'Reply with exactly: AI provider connection test OK.', options = {}) {
  const started = Date.now();
  // Provider connectivity tests are intentionally more tolerant than normal presentation calls.
  // Local Ollama models can spend several seconds loading a model on the first request.
  const testTimeoutMs = Math.min(cappedConfigTimeoutMax(), Math.max(cappedConfigTimeoutMin(), num(options.timeoutMs, 60000)));

  function cappedConfigTimeoutMin() { return num(process.env.AI_TIMEOUT_MIN_MS, AI_POLICY_DEFAULTS.timeoutMinMs); }
  function cappedConfigTimeoutMax() { return num(process.env.AI_TIMEOUT_MAX_MS, AI_POLICY_DEFAULTS.timeoutMaxMs); }
  const text = await generateText(prompt, { provider, maxTokens: 80, temperature: 0, timeoutMs: testTimeoutMs, ...options });
  return { ok: Boolean(text), provider: sanitizeProviderName(provider), model: getConfig().providers[sanitizeProviderName(provider)]?.model || null, latencyMs: Date.now() - started, output: text };
}

function getStatus() {
  const c = getConfig();
  const p = c.provider;
  let readiness = 'disabled';
  if (!c.aiEnabled) readiness = 'disabled';
  else if (p === 'ollama') readiness = c.providers.ollama.model ? 'configured' : 'missing_model';
  else if (p === 'local_gguf') {
    const modelPath = require('path').resolve(PROJECT_ROOT, c.providers.local_gguf.model);
    readiness = require('fs').existsSync(modelPath) ? 'configured' : 'missing_model';
  } else readiness = c.providers[p]?.apiKey?.configured ? 'configured' : 'missing_api_key';
  return { ...c, search: getSearchConfig(), readiness, envPath: ENV_PATH, backupDir: ENV_BACKUP_DIR };
}

reloadManagedEnv();

module.exports = {
  buildDeterministicPresentationFallback,
  buildModelSafePresentationPrompt,
  getConfig,
  getStatus,
  generateText,
  formatVerifiedResponse,
  buildPresentationPrompt,
  buildPresentationSystemPrompt,
  buildCompactPresentationEvidence,
  saveConfig,
  removeApiKey,
  testProvider,
  warmupOllama,
  warmupLocalGGUF,
  releaseLocalGGUF,
  streamText,
  streamVerifiedResponse,
  validatePresentationText,
  validatePresentationLanguage,
  reloadManagedEnv,
  MANAGED_KEYS,
  ENV_PATH,
  ensureEnvFile
};

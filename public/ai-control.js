(() => {
  'use strict';
  const state = { config: null, keyInputs: {} };
  const $ = (id) => document.getElementById(id);

  function adminKey() { return sessionStorage.getItem('odop_admin_key') || ''; }
  async function api(url, options = {}) {
    const headers = { 'Content-Type': 'application/json', 'x-admin-key': adminKey(), ...(options.headers || {}) };
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({ success:false, error:`HTTP ${res.status}` }));
    if (!res.ok || data.success === false) throw new Error(data.error ? `${data.error}${data.detail ? `: ${data.detail}` : ''}` : `HTTP ${res.status}`);
    return data;
  }
  function setText(id, text, good = false) { const el = $(id); if (!el) return; el.textContent = text; el.className = `result${good ? ' good':''}`; }
  function render(data) {
    if (!data || !data.config) { throw new Error('AI configuration response is invalid.'); }
    state.config = data.config;
    const c = data.config;
    $('enabled').textContent = c.aiEnabled ? 'ON' : 'OFF';
    $('modeLabel').textContent = c.mode;
    $('providerLabel').textContent = c.provider;
    $('readiness').textContent = c.readiness;
    $('enabledDot').className = c.aiEnabled ? 'check' : 'warn';
    document.querySelectorAll('.mode').forEach(x => x.classList.toggle('active', x.dataset.mode === c.mode));
    document.querySelectorAll('.provider').forEach(x => x.classList.toggle('active', x.dataset.provider === c.provider));
    const policy = c.policy || {};
    const setRange = (id, min, max) => {
      const el = $(id);
      if (!el) return;
      if (Number.isFinite(Number(min))) el.min = String(min);
      if (Number.isFinite(Number(max))) el.max = String(max);
    };
    setRange('timeout', policy.timeoutMinMs, policy.timeoutMaxMs);
    setRange('maxTokens', policy.maxTokensMin, policy.maxTokensMax);
    setRange('presentationMaxTokens', policy.presentationMaxTokensMin, policy.presentationMaxTokensMax);
    setRange('presentationTimeout', policy.presentationTimeoutMinMs, policy.presentationTimeoutMaxMs);
    setRange('firstTokenTimeout', policy.streamFirstTokenTimeoutMinMs, policy.streamFirstTokenTimeoutMaxMs);
    setRange('stallTimeout', policy.streamStallTimeoutMinMs, policy.streamStallTimeoutMaxMs);
    $('timeout').value = c.timeoutMs;
    $('maxTokens').value = c.maxTokens;
    $('temperature').value = c.temperature;
    $('presentationMaxTokens').value = c.presentationMaxTokens;
    $('presentationTimeout').value = c.presentationTimeoutMs;
    $('firstTokenTimeout').value = c.streamFirstTokenTimeoutMs;
    $('stallTimeout').value = c.streamStallTimeoutMs;
    $('understandingMode').value = c.understandingMode || 'off';
    $('fallback').checked = c.fallbackToDeterministic;
    $('localGgufPath').value = c.providers.local_gguf?.model || 'models/llama3.gguf';
    $('ollamaBase').value = c.providers.ollama.baseUrl; $('ollamaModel').value = c.providers.ollama.model; $('ollamaKeyState').textContent = c.providers.ollama.apiKey.configured ? c.providers.ollama.apiKey.masked : 'Not configured';
    $('openaiBase').value = c.providers.openai.baseUrl; $('openaiModel').value = c.providers.openai.model; $('openaiKeyState').textContent = c.providers.openai.apiKey.configured ? c.providers.openai.apiKey.masked : 'Not configured';
    $('geminiBase').value = c.providers.gemini.baseUrl; $('geminiModel').value = c.providers.gemini.model; $('geminiKeyState').textContent = c.providers.gemini.apiKey.configured ? c.providers.gemini.apiKey.masked : 'Not configured';
    $('groqBase').value = c.providers.groq.baseUrl; $('groqModel').value = c.providers.groq.model; $('groqKeyState').textContent = c.providers.groq.apiKey.configured ? c.providers.groq.apiKey.masked : 'Not configured';
    $('deepseekBase').value = c.providers.deepseek.baseUrl; $('deepseekModel').value = c.providers.deepseek.model; $('deepseekKeyState').textContent = c.providers.deepseek.apiKey.configured ? c.providers.deepseek.apiKey.masked : 'Not configured';
    $('compatBase').value = c.providers.compatible.baseUrl; $('compatModel').value = c.providers.compatible.model; $('compatKeyState').textContent = c.providers.compatible.apiKey.configured ? c.providers.compatible.apiKey.masked : 'Not configured';
    const summary = $('statusSummary'); if (summary) summary.innerHTML = `<div class="kv"><div>AI</div><div><span class="${c.aiEnabled?'check':'warn'}">${c.aiEnabled?'Enabled':'Disabled'}</span></div><div>Mode</div><div>${c.mode}</div><div>Provider</div><div>${c.provider}</div><div>Readiness</div><div>${c.readiness}</div><div>Safety</div><div>Presentation-only = true; calculation/scheme-selection/fact-generation by AI = false</div></div>`;
  }
  async function load() { try { const d = await api('/api/admin/ai/config'); render(d); } catch(e){ setText('saveResult', e.message, false); setText('testResult', `Unable to load AI configuration: ${e.message}`, false); } }

  document.querySelectorAll('.mode').forEach(el => el.addEventListener('click', () => { document.querySelectorAll('.mode').forEach(x => x.classList.remove('active')); el.classList.add('active'); $('modeInput').value = el.dataset.mode; const label = $('modeLabel'); if (label) label.textContent = el.dataset.mode; $('enabled').textContent = el.dataset.mode === 'off' ? 'OFF' : 'ON'; }));
  document.querySelectorAll('.provider').forEach(el => el.addEventListener('click', () => { document.querySelectorAll('.provider').forEach(x => x.classList.remove('active')); el.classList.add('active'); $('providerInput').value = el.dataset.provider; const label = $('providerLabel'); if (label) label.textContent = el.dataset.provider; }));

  $('saveBtn').addEventListener('click', async () => {
    const payload = {
      AI_MODE: $('modeInput').value,
      AI_PROVIDER: $('providerInput').value,
      AI_TIMEOUT_MS: $('timeout').value,
      AI_MAX_TOKENS: $('maxTokens').value,
      AI_TEMPERATURE: $('temperature').value,
      AI_PRESENTATION_MAX_TOKENS: $('presentationMaxTokens').value,
      AI_PRESENTATION_TIMEOUT_MS: $('presentationTimeout').value,
      AI_STREAM_FIRST_TOKEN_TIMEOUT_MS: $('firstTokenTimeout').value,
      AI_STREAM_STALL_TIMEOUT_MS: $('stallTimeout').value,
      AI_UNDERSTANDING_MODE: $('understandingMode').value,
      QUESTION_UNDERSTANDING_AI: $('understandingMode').value === 'advisory' ? 'true' : 'false',
      AI_FALLBACK_TO_DETERMINISTIC: $('fallback').checked ? 'true' : 'false',
      LOCAL_GGUF_MODEL_PATH: $('localGgufPath').value,
      OLLAMA_BASE_URL: $('ollamaBase').value, OLLAMA_MODEL: $('ollamaModel').value,
      OPENAI_BASE_URL: $('openaiBase').value, OPENAI_MODEL: $('openaiModel').value,
      GEMINI_BASE_URL: $('geminiBase').value, GEMINI_MODEL: $('geminiModel').value,
      GROQ_BASE_URL: $('groqBase').value, GROQ_MODEL: $('groqModel').value,
      DEEPSEEK_BASE_URL: $('deepseekBase').value, DEEPSEEK_MODEL: $('deepseekModel').value,
      AI_COMPATIBLE_BASE_URL: $('compatBase').value, AI_COMPATIBLE_MODEL: $('compatModel').value
    };
    ['ollama','openai','gemini','groq','deepseek','compatible'].forEach(p => {
      const id = p === 'compatible' ? 'compatKey' : `${p}Key`;
      const val = $(id).value;
      if (val) payload[{ollama:'OLLAMA_API_KEY',openai:'OPENAI_API_KEY',gemini:'GEMINI_API_KEY',groq:'GROQ_API_KEY',deepseek:'DEEPSEEK_API_KEY',compatible:'AI_COMPATIBLE_API_KEY'}[p]] = val;
    });
    try { const d = await api('/api/admin/ai/config', {method:'PUT', body:JSON.stringify(payload)}); render(d); ['ollamaKey','openaiKey','geminiKey','groqKey','deepseekKey','compatKey'].forEach(id => $(id).value=''); setText('saveResult', 'Saved to .env and applied to the running process immediately.', true); } catch(e){ setText('saveResult', e.message, false); }
  });

  document.querySelectorAll('[data-remove-key]').forEach(btn => btn.addEventListener('click', async () => {
    const provider = btn.dataset.removeKey;
    if (!confirm(`Remove ${provider} API key from .env?`)) return;
    try { const d = await api(`/api/admin/ai/key/${encodeURIComponent(provider)}`, {method:'DELETE'}); render(d); setText('saveResult', `${provider} API key removed.`, true); } catch(e){ setText('saveResult', e.message, false); }
  }));

  $('testBtn').addEventListener('click', async () => {
    const provider = $('providerInput').value;
    const prompt = $('testPrompt').value.trim() || 'Reply with exactly: AI provider connection test OK.';
    setText('testResult','Testing provider...');
    try { const d = await api('/api/admin/ai/test', {method:'POST', body:JSON.stringify({provider, prompt})}); setText('testResult', `[${d.result.provider} / ${d.result.model}] ${d.result.latencyMs} ms\n\n${d.result.output}`, true); } catch(e){ setText('testResult', `Provider test failed: ${e.message}`, false); }
  });

  $('sampleBtn').addEventListener('click', async () => {
    const provider = $('providerInput').value;
    const evidence = { scheme:'PMEGP', project_cost:'20 lakh', subsidy:'3 lakh', own_contribution:'2 lakh', bank_loan:'15 lakh' };
    const question = 'PMEGP me 20 lakh project par meri subsidy kitni hai?';
    setText('sampleResult','Testing verified-result presentation...');
    try { const d = await api('/api/admin/ai/test-presentation', {method:'POST', body:JSON.stringify({provider, question, evidence})}); setText('sampleResult', d.result.output || '(empty output)', true); } catch(e){ setText('sampleResult', e.message, false); }
  });

  $('reloadBtn').addEventListener('click', load);
  $('backupNote').textContent = 'Every .env save creates a timestamped backup under .data/ai-config-backups. Secrets are never returned to the browser in clear text.';
  load();
})();

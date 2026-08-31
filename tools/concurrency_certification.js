'use strict';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:3000/api/ask';
const LEVELS = [10, 25, 50, 100];
const TIMEOUT_MS = Number(process.env.REQUEST_TIMEOUT_MS || 30000);

const CASES = [
  { id: 'PMEGP_DEF', q: 'PMEGP kya hai', expectMode: 'scheme_detail_full', mustText: ['PMEGP'] },
  { id: 'MUDRA_DEF', q: 'MUDRA loan kya hota hai', mustText: ['MUDRA'] },
  { id: 'PMEGP_SUBSIDY', q: 'PMEGP me 10 lakh project par subsidy kitni milegi', expectMode: 'clarification_needed', mustMissingInputs: ['location_category', 'user_category'] },
  { id: 'ODOP_SUBSIDY', q: 'ODOP Margin Money me 30 lakh project me subsidy?', expectMode: 'calculation', mustResult: { subsidy: 6.25 } },
  { id: 'CMYUVA', q: 'CM-YUVA me 8 lakh project me margin money kitni?', expectMode: 'calculation', mustResult: { margin_money: 0.8 } },
  { id: 'MYSY', q: 'MYSY me 10 lakh manufacturing project me kitna loan', expectMode: 'calculation', mustResult: { bank_loan: 7.5 } },
  { id: 'TREDS', q: 'TReDS kya hai', mustText: ['TReDS'] },
  { id: 'ZED', q: 'ZED certification scheme kya hai', mustText: ['ZED'] },
];

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const started = performance.now();
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const text = await res.text();
    const latency = performance.now() - started;
    let body;
    try { body = JSON.parse(text); } catch (_) { body = null; }
    return { ok: true, status: res.status, latency, body, text };
  } catch (error) {
    return { ok: false, status: 0, latency: performance.now() - started, error: error?.message || String(error) };
  } finally {
    clearTimeout(timer);
  }
}

function selectCase(i, round) {
  // Deterministic distribution across the full workload.
  return CASES[(i + round * 3) % CASES.length];
}

function almostEqual(a, b, eps = 1e-9) {
  return typeof a === 'number' && Number.isFinite(a) && Math.abs(a - b) <= eps;
}

function validateResponse(testCase, result) {
  if (!result.ok) return `transport_error: ${result.error}`;
  if (result.status !== 200) return `HTTP_${result.status}`;
  if (!result.body || result.body.success !== true) return 'invalid_json_success';

  if (testCase.expectMode && result.body.mode !== testCase.expectMode) {
    return `mode_mismatch=${result.body.mode || 'missing'} expected=${testCase.expectMode}`;
  }

  const combined = `${String(result.body.reply || '')}\n${JSON.stringify(result.body.result || {})}`;
  for (const expected of (testCase.mustText || [])) {
    if (!combined.toLowerCase().includes(expected.toLowerCase())) {
      return `missing_expected_text=${expected}`;
    }
  }

  if (testCase.mustResult) {
    const actual = result.body.result || {};
    for (const [key, expected] of Object.entries(testCase.mustResult)) {
      if (!almostEqual(actual[key], expected)) {
        return `result_mismatch=${key}:${actual[key]} expected=${expected}`;
      }
    }
  }

  if (testCase.mustMissingInputs) {
    const actualMissing = Array.isArray(result.body.missingInputs) ? result.body.missingInputs : [];
    for (const expected of testCase.mustMissingInputs) {
      if (!actualMissing.includes(expected)) return `missing_required_input=${expected}`;
    }
  }
  return null;
}

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[index];
}

async function runLevel(concurrency) {
  const started = performance.now();
  const jobs = Array.from({ length: concurrency }, (_, i) => {
    const testCase = selectCase(i, concurrency);
    const sessionId = `concurrency-${concurrency}-${Date.now()}-${i}`;
    return fetchWithTimeout(BASE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: testCase.q, sessionId })
    }).then(result => ({ testCase, sessionId, result }));
  });

  const results = await Promise.all(jobs);
  const elapsed = performance.now() - started;
  const errors = [];
  const latencies = [];
  let pass = 0;
  let throttled = 0;

  for (const item of results) {
    latencies.push(item.result.latency);
    if (item.result.status === 429) throttled++;
    const error = validateResponse(item.testCase, item.result);
    if (error) errors.push({ case: item.testCase.id, q: item.testCase.q, error, status: item.result.status });
    else pass++;
  }

  return {
    concurrency,
    total: results.length,
    pass,
    fail: results.length - pass,
    throttled,
    elapsed_ms: Math.round(elapsed),
    avg_ms: Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length),
    p95_ms: Math.round(percentile(latencies, 95)),
    max_ms: Math.round(Math.max(...latencies)),
    errors: errors.slice(0, 10),
  };
}

async function runContextIsolation() {
  // Each session starts with an explicit scheme and then asks a follow-up.
  // A leakage would typically surface as the second answer using the wrong scheme.
  const pairs = [
    { name: 'A', first: 'PMEGP', second: 'isme subsidy kitni', forbidden: 'MUDRA' },
    { name: 'B', first: 'MUDRA', second: 'isme loan kitna milta hai', forbidden: 'PMEGP' },
    { name: 'C', first: 'MYSY', second: 'isme margin money kitni', forbidden: 'PMEGP' },
    { name: 'D', first: 'ODOP Margin Money', second: 'isme subsidy kitni', forbidden: 'MUDRA' },
  ];
  const failures = [];
  for (const pair of pairs) {
    const sessionId = `isolation-${pair.name}-${Date.now()}`;
    const first = await fetchWithTimeout(BASE_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: pair.first, sessionId })
    });
    if (first.status !== 200 || !first.body?.success) {
      failures.push(`${pair.name}: first_request_failed`);
      continue;
    }
    const second = await fetchWithTimeout(BASE_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: pair.second, sessionId })
    });
    const combined = `${second.body?.reply || ''}\n${second.body?.scheme?.name || ''}`;
    if (second.status !== 200 || !second.body?.success) {
      failures.push(`${pair.name}: followup_failed`);
    } else if (combined.toLowerCase().includes(pair.forbidden.toLowerCase())) {
      failures.push(`${pair.name}: forbidden_entity_leak=${pair.forbidden}`);
    }
  }
  return { total: pairs.length, pass: pairs.length - failures.length, fail: failures.length, failures };
}

(async () => {
  console.log('='.repeat(78));
  console.log('ODOP AI ADVISOR — CONCURRENCY CERTIFICATION');
  console.log(`API: ${BASE_URL}`);
  console.log(`Levels: ${LEVELS.join(' → ')} concurrent requests`);
  console.log('Validation: HTTP status + structured/result content + session isolation');
  console.log('='.repeat(78));

  // Quick health check.
  const health = await fetchWithTimeout(BASE_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ question: 'PMEGP kya hai', sessionId: `health-${Date.now()}` })
  });
  if (health.status !== 200) {
    console.error(`HEALTH CHECK FAIL: HTTP ${health.status || 'NO_RESPONSE'}`);
    process.exit(2);
  }

  const levelResults = [];
  for (const level of LEVELS) {
    const result = await runLevel(level);
    levelResults.push(result);
    console.log(`LEVEL ${level}: ${result.pass}/${result.total} PASS | ${result.fail} FAIL | 429=${result.throttled} | avg=${result.avg_ms}ms | p95=${result.p95_ms}ms | max=${result.max_ms}ms`);
    if (result.fail > 0 || result.throttled > 0) {
      console.log(JSON.stringify(result.errors, null, 2));
      break;
    }
    await sleep(250);
  }

  const isolation = await runContextIsolation();
  console.log(`SESSION ISOLATION: ${isolation.pass}/${isolation.total} PASS | ${isolation.fail} FAIL`);
  if (isolation.fail) console.log(JSON.stringify(isolation.failures, null, 2));

  const completedAll = levelResults.length === LEVELS.length;
  const allPass = completedAll && levelResults.every(r => r.fail === 0 && r.throttled === 0) && isolation.fail === 0;
  const summary = {
    timestamp: new Date().toISOString(),
    base_url: BASE_URL,
    levels: levelResults,
    session_isolation: isolation,
    release_pass: allPass,
  };

  require('fs').mkdirSync('test-results', { recursive: true });
  require('fs').writeFileSync('test-results/concurrency-certification-results.json', JSON.stringify(summary, null, 2));

  console.log('='.repeat(78));
  console.log(`CONCURRENCY CERTIFICATION: ${allPass ? 'PASS' : 'FAIL'}`);
  console.log('JSON: test-results/concurrency-certification-results.json');
  console.log('='.repeat(78));

  process.exit(allPass ? 0 : 1);
})().catch(error => {
  console.error('FATAL:', error?.stack || error);
  process.exit(2);
});

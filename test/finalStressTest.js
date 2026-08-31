const fs = require('fs');
const path = require('path');
const { semanticExpected, sessionIdForTest } = require('../tools/adversarial_oracle_current');

const BASE_URL = process.env.ODOP_BASE_URL || 'http://127.0.0.1:3000';
const API_URL = `${BASE_URL}/api/ask`;
const DELAY_MS = Number(process.env.STRESS_DELAY_MS || 350);
const TIMEOUT_MS = Number(process.env.STRESS_TIMEOUT_MS || 30000);
const MAX_429_RETRIES = Number(process.env.STRESS_429_RETRIES || 2);
const semanticCases = require('../tests/final_semantic_cases.json');
const calculationCases = require('../tests/final_calculation_cases.json');
const OUT_DIR = path.join(process.cwd(), 'test-results');
const OUT_JSON = path.join(OUT_DIR, 'final-stress-results.json');
const OUT_MD = path.join(OUT_DIR, 'final-stress-report.md');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function numbers(text) {
  return (String(text || '').match(/\b\d+(?:,\d{2,3})*(?:\.\d+)?\b/g) || [])
    .map(x => Number(x.replace(/,/g, ''))).filter(Number.isFinite);
}
function approxHas(text, expected) {
  return numbers(text).some(n => Math.abs(n - expected) <= Math.max(0.01, Math.abs(expected) * 0.005));
}

async function ask(question, sessionId) {
  for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const started = Date.now();
    try {
      const res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, sessionId }),
        signal: controller.signal
      });
      const text = await res.text();
      let body; try { body = JSON.parse(text); } catch { body = { raw: text }; }
      if (res.status === 429 && attempt < MAX_429_RETRIES) {
        const retryAfter = Number(res.headers.get('retry-after') || 2);
        await sleep(Math.min(retryAfter * 1000, 5000));
        continue;
      }
      return { status: res.status, body, headers: Object.fromEntries(res.headers.entries()), ms: Date.now() - started };
    } catch (e) {
      if (attempt >= MAX_429_RETRIES) return { status: 0, body: null, headers: {}, error: e.message || String(e), ms: Date.now() - started };
      await sleep(1000);
    } finally { clearTimeout(timer); }
  }
}

function evaluateSemantic(tc, r) {
  const body = r.body || {};
  const transportPass = r.status >= 200 && r.status < 300 && Boolean(body);
  let semanticFailures = [];
  try { semanticFailures = semanticExpected(tc, body) || []; }
  catch (e) { semanticFailures = [{ type: 'oracle_error', message: e.message || String(e) }]; }
  return {
    ...tc,
    status: r.status,
    ms: r.ms,
    transportPass,
    semanticPass: transportPass && semanticFailures.length === 0,
    mode: body.mode || body.intent || null,
    schemeId: body.scheme?.id || body.schemeId || null,
    reply: typeof body.reply === 'string' ? body.reply : '',
    error: r.error || body.error || null,
    semanticFailures,
    classification: r.status === 429 ? 'THROTTLED' : transportPass && !semanticFailures.length ? 'PASS' : transportPass ? 'SEMANTIC_FAIL' : 'TRANSPORT_FAIL'
  };
}

function evaluateCalculation(tc, r) {
  const body = r.body || {};
  const reply = typeof body.reply === 'string' ? body.reply : '';
  const missing = tc.expectedNumbers.filter(n => !approxHas(reply, n));
  return {
    ...tc,
    status: r.status,
    ms: r.ms,
    transportPass: r.status >= 200 && r.status < 300 && Boolean(body),
    calculationPass: missing.length === 0,
    reply,
    missingExpectedNumbers: missing,
    mode: body.mode || body.intent || null,
    schemeId: body.scheme?.id || body.schemeId || null,
    error: r.error || body.error || null,
    classification: r.status === 429 ? 'THROTTLED' : (r.status >= 200 && r.status < 300 && !missing.length ? 'PASS' : (r.status >= 200 && r.status < 300 ? 'CALCULATION_FAIL' : 'TRANSPORT_FAIL'))
  };
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log('='.repeat(78));
  console.log('ODOP AI ADVISOR — FINAL RELEASE STRESS TEST');
  console.log(`API: ${API_URL}`);
  console.log(`Semantic cases: ${semanticCases.length} | Calculation gate: ${calculationCases.length}`);
  console.log(`Delay: ${DELAY_MS}ms | 429 retries: ${MAX_429_RETRIES}`);
  console.log('='.repeat(78));

  const health = await ask('PMEGP kya hai?', `stress-health-${Date.now()}`);
  if (health.status !== 200) {
    console.error(`❌ API health check failed: HTTP ${health.status}`);
    console.error(health.body || health.error || 'Unknown error');
    process.exit(2);
  }

  const semanticResults = [];
  for (const tc of semanticCases) {
    const sid = sessionIdForTest(tc);
    const r = await ask(tc.question, sid);
    const out = evaluateSemantic({ id: tc.id, question: tc.question, expectedMode: tc.expectedMode, expectedSchemeId: tc.expectedSchemeId }, r);
    semanticResults.push(out);
    console.log(`${out.classification === 'PASS' ? 'PASS' : out.classification === 'THROTTLED' ? 'RATE' : 'FAIL'} | ${tc.id} | HTTP ${out.status} | ${out.classification} | ${tc.question.slice(0, 90)}`);
    await sleep(DELAY_MS);
  }

  const calcResults = [];
  for (const tc of calculationCases) {
    const r = await ask(tc.question, `calc-${tc.id}-${Date.now()}`);
    const out = evaluateCalculation(tc, r);
    calcResults.push(out);
    console.log(`${out.classification === 'PASS' ? 'PASS' : out.classification === 'THROTTLED' ? 'RATE' : 'FAIL'} | ${tc.id} | HTTP ${out.status} | ${out.classification} | ${tc.question}`);
    await sleep(DELAY_MS);
  }

  const all = [...semanticResults, ...calcResults];
  const summary = {
    generatedAt: new Date().toISOString(),
    apiUrl: API_URL,
    semanticTotal: semanticResults.length,
    semanticPass: semanticResults.filter(x => x.classification === 'PASS').length,
    semanticFail: semanticResults.filter(x => x.classification === 'SEMANTIC_FAIL').length,
    semanticTransportFail: semanticResults.filter(x => x.classification === 'TRANSPORT_FAIL').length,
    semanticThrottled: semanticResults.filter(x => x.classification === 'THROTTLED').length,
    calculationTotal: calcResults.length,
    calculationPass: calcResults.filter(x => x.classification === 'PASS').length,
    calculationFail: calcResults.filter(x => x.classification === 'CALCULATION_FAIL').length,
    calculationTransportFail: calcResults.filter(x => x.classification === 'TRANSPORT_FAIL').length,
    calculationThrottled: calcResults.filter(x => x.classification === 'THROTTLED').length,
    totalRequests: all.length,
    releasePass: all.every(x => x.classification === 'PASS')
  };

  fs.writeFileSync(OUT_JSON, JSON.stringify({ summary, semanticResults, calculationResults: calcResults }, null, 2), 'utf8');
  const md = ['# ODOP Final Release Stress Test Report','',`Generated: ${summary.generatedAt}`,`API: ${API_URL}`,'',
    `Semantic: **${summary.semanticPass}/${summary.semanticTotal} PASS**`,
    `Calculation gate: **${summary.calculationPass}/${summary.calculationTotal} PASS**`,
    `Throttled: **${summary.semanticThrottled + summary.calculationThrottled}**`,
    '', 'A PASS means controlled HTTP response + semantic oracle/calculation validation. HTTP 429 is never PASS.',''];
  for (const r of all) {
    if (r.classification === 'PASS') continue;
    md.push(`## ${r.id} — ${r.classification}`);
    md.push(`**Question:** ${r.question}`);
    md.push(`**HTTP:** ${r.status} | **Mode:** ${r.mode || '[none]'} | **Scheme:** ${r.schemeId || '[none]'}`);
    if (r.semanticFailures?.length) md.push(`**Semantic failures:** ${JSON.stringify(r.semanticFailures)}`);
    if (r.missingExpectedNumbers?.length) md.push(`**Missing expected numbers:** ${r.missingExpectedNumbers.join(', ')}`);
    md.push('```text', r.reply || r.error || '[no reply]', '```','');
  }
  md.push('## Answer sample/review data', 'Open `final-stress-results.json` for every actual answer, including PASS cases.');
  fs.writeFileSync(OUT_MD, md.join('\n'), 'utf8');

  console.log('\n' + '='.repeat(78));
  console.log(`SEMANTIC: ${summary.semanticPass}/${summary.semanticTotal} PASS`);
  console.log(`CALCULATION: ${summary.calculationPass}/${summary.calculationTotal} PASS`);
  console.log(`THROTTLED: ${summary.semanticThrottled + summary.calculationThrottled}`);
  console.log(`RELEASE PASS: ${summary.releasePass}`);
  console.log(`JSON: ${OUT_JSON}`);
  console.log(`REPORT: ${OUT_MD}`);
  console.log('='.repeat(78));
  process.exitCode = summary.releasePass ? 0 : 1;
})();

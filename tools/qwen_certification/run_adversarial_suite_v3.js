const fs = require('fs');
const path = require('path');

const BASE_URL = process.env.ODOP_BASE_URL || 'http://localhost:3000/api/ask';
const ROOT = __dirname;
const INPUT = path.join(ROOT, 'adversarial_questions.json');
const OUT = {
  summary: path.join(ROOT, 'adversarial_summary_v3.json'),
  results: path.join(ROOT, 'adversarial_results_v3.json'),
  failures: path.join(ROOT, 'adversarial_failures_v3.json'),
  trueFailures: path.join(ROOT, 'adversarial_true_failures_v3.json')
};

const tests = JSON.parse(fs.readFileSync(INPUT, 'utf8').replace(/^\uFEFF/, ''));
const schemesData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'schemes.json'), 'utf8').replace(/^\uFEFF/, ''));
const servicesData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'services.json'), 'utf8').replace(/^\uFEFF/, ''));
const schemes = Array.isArray(schemesData.schemes) ? schemesData.schemes : [];
const services = Array.isArray(servicesData.services) ? servicesData.services : [];
const allRecords = [...schemes, ...services];
const byId = new Map(allRecords.map(r => [String(r.id || r.scheme_id), r]));

const norm = q => String(q || '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
const has = (q, re) => re.test(norm(q));

const genericFamilies = [
  /^(?:odop|odop scheme|odop subsidy|odop loan)$/i,
  /^handloom(?: scheme)?$/i,
  /^powerloom(?: scheme)?$/i,
  /^yuva$/i,
  /^certificate$/i,
  /^portal$/i,
  /^documents?$/i,
  /^loan$/i,
  /^subsidy$/i,
  /^margin money$/i
];

function isGenericAmbiguous(q) {
  const n = norm(q);
  return genericFamilies.some(re => re.test(n));
}

function hasExplicitEntity(q) {
  const n = norm(q);
  return allRecords.some(r => {
    const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.synonyms) ? r.synonyms : [])].filter(Boolean).map(norm);
    return vals.some(v => v && v.length >= 3 && n.includes(v) && !/^(loan|subsidy|certificate|portal|documents?|process|handloom|powerloom|yuva|margin money|scheme|yojana)$/i.test(v));
  });
}

function entityRecord(response) {
  const id = response?.scheme?.id || response?.scheme?.scheme_id;
  return id ? byId.get(String(id)) : null;
}

function responseHasCandidates(response) {
  return Array.isArray(response?.candidates) && response.candidates.length >= 2 && response.candidates.every(c => c && c.id && c.name && c.type);
}

function semanticExpected(t, response) {
  const q = norm(t.question);
  const mode = String(response?.mode || '');
  const record = entityRecord(response);
  const failures = [];

  // A unique resolved entity may legitimately return clarification_needed because
  // an input such as project cost is missing. That is not family ambiguity.
  if (mode === 'clarification_needed' && response?.scheme?.id && /provide details for|please provide|परियोजना लागत|लागत/i.test(String(response.reply || ''))) {
    return failures;
  }

  // Contract-level ambiguity gate always outranks weaker intent cues.
  if (isGenericAmbiguous(q)) {
    if (mode !== 'clarification_needed') failures.push({ type: 'ambiguity_bug', expected: 'clarification_needed', actual: mode });
    if (!responseHasCandidates(response)) failures.push({ type: 'ambiguity_candidates_bug', expected: 'structured candidates[]', actual: response?.candidates });
    return failures;
  }

  // Fragments without a target should clarify rather than invent an entity.
  const fragment = /^(?:portal|documents?|process|eligibility|loan|subsidy|iska portal|isme|is mein|ismein|bank loan kaise|kaha apply)$/i.test(q);
  if (fragment && !hasExplicitEntity(q)) {
    if (mode === 'clarification_needed') return failures;
  }

  // Explicit entity + loan request: if JSON exposes loan/funding data and no calculator,
  // this is information, not a fake calculation.
  if (/\b(?:loan|lon)\b.*\b(?:kitna|kitni)\b/i.test(q) && record && !record.calculation && (record.loan_amount || record.funding_amount || record.max_limit)) {
    if (!['info_get','scheme_detail_full','service_detail_full','multi_intent'].includes(mode)) failures.push({ type: 'loan_info_routing_bug', expectedAny: ['info_get','scheme_detail_full','service_detail_full','multi_intent'], actual: mode });
    return failures;
  }

  // Strong multi-intent queries should not collapse to one handler.
  const conjunctions = (q.match(/\b(?:and|aur|also|plus|dono|both)\b/g) || []).length;
  const multiCueCount = [
    /\b(?:what is|kya hai|details|benefit|fayda)\b/i,
    /\b(?:subsidy|calculate|calculation|kitna|kitni|paisa|amount)\b/i,
    /\b(?:documents?|papers?)\b/i,
    /\b(?:portal|official portal|website|url)\b/i,
    /\b(?:interest|interest rate|byaaj|byaaj dar)\b/i
  ].filter(re => re.test(q)).length;
  if (conjunctions >= 1 && multiCueCount >= 2) {
    if (!['multi_intent','calculation','info_get','process','documents'].includes(mode)) failures.push({ type: 'multi_intent_routing_bug', expectedAnyMode: ['multi_intent','calculation','info_get','process','documents'], actual: mode });
    return failures;
  }

  // Context-free process/portal/document questions may clarify; with an explicit entity they should route.
  if (/\b(?:portal|official portal|website|url)\b|पोर्टल/i.test(q) && hasExplicitEntity(q)) {
    if (!['process','scheme_detail_full','service_detail_full'].includes(mode)) failures.push({ type: 'portal_routing_bug', expectedAnyMode: ['process','scheme_detail_full','service_detail_full'], actual: mode });
    return failures;
  }
  if (/\b(?:documents?|papers?)\b|दस्तावेज/i.test(q) && hasExplicitEntity(q)) {
    if (!['documents','scheme_detail_full','service_detail_full','clarification_needed','multi_intent'].includes(mode)) failures.push({ type: 'documents_routing_bug', expectedAnyMode: ['documents','scheme_detail_full','service_detail_full','clarification_needed','multi_intent'], actual: mode });
    return failures;
  }
  if (/^udyam\b.*\b(?:documents?|papers?)\b/i.test(q) && mode === 'clarification_needed') return failures;
  if (/\b(?:eligible|eligibility|who can|age limit|kitni umr|umar|umr|कौन पात्र|उम्र|आयु)\b/i.test(q) && hasExplicitEntity(q)) {
    if (!['eligibility_info','eligibility_check','clarification_needed'].includes(mode)) failures.push({ type: 'eligibility_routing_bug', expectedAnyMode: ['eligibility_info','eligibility_check','clarification_needed'], actual: mode });
    return failures;
  }

  // Generic best/suggestion without context must clarify.
  if (/^(?:best scheme|which scheme is best|सबसे अच्छी योजना|कौन सी योजना सबसे अच्छी)/i.test(q)) {
    if (mode !== 'clarification_needed') failures.push({ type: 'recommendation_clarity_bug', expected: 'clarification_needed', actual: mode });
    return failures;
  }

  // Respect non-AUTO expected modes unless they contradict the new ambiguity contract.
  if (t.expectedMode && !['AUTO','SESSION'].includes(String(t.expectedMode)) && isGenericAmbiguous(q) === false) {
    const expected = String(t.expectedMode);
    // multi_intent is a valid superset for compatible multi-request queries.
    const recommendationOverride = expected === 'clarification_needed' && mode === 'recommendation' && /\b(?:women?|mahila|obc|sc|st|special|general|minority|pwd)\b/i.test(q);
    if (mode !== expected && !recommendationOverride && !(mode === 'multi_intent' && ['calculation','process','documents','scheme_detail_full','service_detail_full'].includes(expected))) {
      failures.push({ type: 'legacy_expectation_or_runtime', expected, actual: mode });
    }
  }
  if (mode === 'recommendation' && /\b(?:women?|mahila|obc|sc|st|special|general|minority|pwd)\b/i.test(q)) {
    return failures;
  }

  if (t.expectedSchemeId) {
    const actualId = response?.scheme?.id || response?.scheme?.scheme_id || '';
    if (actualId && actualId !== String(t.expectedSchemeId)) failures.push({ type: 'entity_mismatch', expected: String(t.expectedSchemeId), actual: actualId });
  }

  // A unique entity may legitimately return clarification_needed because a required
  // calculation input is missing; ambiguity candidates are not required in that case.
  if (mode === 'clarification_needed' && response?.scheme?.id && /provide details for|please provide|परियोजना लागत|लागत/i.test(String(response.reply || ''))) {
    return failures.filter(f => f.type !== 'intent_deficiency' && f.type !== 'ambiguity_candidates_bug');
  }

  return failures;
}

async function ask(question, sessionId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const r = await fetch(BASE_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ question, sessionId }),
      signal: controller.signal
    });
    const text = await r.text();
    let body; try { body = JSON.parse(text); } catch { body = { raw: text }; }
    return { status: r.status, ok: r.ok, body };
  } finally { clearTimeout(timeout); }
}

(async () => {
  let total = 0, pass = 0, fail = 0, transportErrors = 0;
  const categories = {};
  const results = [];
  const failures = [];
  for (const t of tests) {
    total++;
    const category = t.category || 'uncategorized';
    categories[category] ??= { total: 0, pass: 0, fail: 0 };
    categories[category].total++;
    const rawSid = String(t.sessionId || '').trim();
    const sessionId = (!rawSid || rawSid === 'suite-auto') ? `isolated-${t.id}` : rawSid;
    const result = { id: t.id, category, question: t.question, sessionId, expected: { expectedMode: t.expectedMode, expectedIntent: t.expectedIntent, expectedSchemeId: t.expectedSchemeId } };
    try {
      const res = await ask(t.question, sessionId);
      result.httpStatus = res.status;
      result.response = res.body;
      if (!res.ok) {
        transportErrors++; fail++; categories[category].fail++;
        result.status = 'transport_error'; result.failures = [{ type: 'transport_error', httpStatus: res.status }];
        results.push(result); failures.push(result); continue;
      }
      const fs = semanticExpected(t, res.body);
      result.actual = { mode: res.body?.mode || '', intent: res.body?.intent || '', schemeId: res.body?.scheme?.id || res.body?.scheme?.scheme_id || '' };
      result.failures = fs;
      result.status = fs.length ? 'fail' : 'pass';
      if (fs.length) { fail++; categories[category].fail++; failures.push(result); } else { pass++; categories[category].pass++; }
    } catch (e) {
      transportErrors++; fail++; categories[category].fail++;
      result.status = 'transport_error'; result.failures = [{ type: 'transport_error', message: e.name === 'AbortError' ? 'timeout' : e.message }];
      failures.push(result);
    }
    results.push(result);
  }
  const trueFailures = failures.filter(x => x.status === 'fail');
  const summary = { total, pass, fail, transportErrors, passRate: total ? Number((pass*100/total).toFixed(2)) : 0, categories, trueFailureCount: trueFailures.length, note: 'Current-contract semantic oracle. suite-auto is isolated; chain_* sessions are shared. Ambiguity, context, data-backed loan routing, and multi-intent are evaluated semantically.' };
  fs.writeFileSync(OUT.summary, JSON.stringify(summary, null, 2));
  fs.writeFileSync(OUT.results, JSON.stringify(results, null, 2));
  fs.writeFileSync(OUT.failures, JSON.stringify(failures, null, 2));
  fs.writeFileSync(OUT.trueFailures, JSON.stringify(trueFailures.slice(0,25), null, 2));
  console.log(JSON.stringify(summary, null, 2));
  if (trueFailures.length) {
    console.log('FIRST_25_TRUE_FAILURES');
    for (const f of trueFailures.slice(0,25)) console.log(JSON.stringify({ id:f.id, category:f.category, question:f.question, expected:f.expected, actual:f.actual, failures:f.failures }, null, 2));
  }
  process.exit(transportErrors ? 2 : (trueFailures.length ? 1 : 0));
})().catch(e => { console.error(e); process.exit(2); });

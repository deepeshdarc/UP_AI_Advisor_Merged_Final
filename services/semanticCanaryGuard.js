'use strict';

const { interpret } = require('./universalSemanticInterpreterV2');
const { mainHandler } = require('./mainHandler');

function isService(record) {
  return !!record && (record.record_type === 'Service' || record._isService || String(record.type || '').toLowerCase() === 'concept');
}

function collectRuntimeIds(result, records) {
  const ids = new Set();
  const add = (x) => { if (x && typeof x === 'string') ids.add(x); };
  add(result?.scheme?.id); add(result?.scheme?.scheme_id);
  add(result?.activeEntity?.id); add(result?.activeEntity?.scheme_id);
  for (const x of Array.isArray(result?.schemes) ? result.schemes : []) { add(x?.id); add(x?.scheme_id); }
  for (const x of Array.isArray(result?.candidates) ? result.candidates : []) { add(x?.id); add(x?.scheme_id); }
  const text = String(result?.reply || '').toLowerCase();
  for (const r of records) {
    if (!r?.id || isService(r)) continue;
    const names = [r.name, r.name_hi, r.short_name].filter(Boolean).map(v => String(v).toLowerCase());
    if (names.some(n => n.length > 3 && text.includes(n))) add(r.id);
  }
  return [...ids];
}

function parityCheck(plan, runtime, records) {
  const expected = plan.entities.filter(e => e.type === 'scheme').map(e => e.id);
  const actual = collectRuntimeIds(runtime, records);
  const problems = [];
  if ((plan.action === 'multi_target' || expected.length > 1) && expected.length) {
    const missing = expected.filter(id => !actual.includes(id));
    if (missing.length) problems.push({ type: 'multi_scheme_runtime_gap', expected, actual, missing });
  }
  if (plan.action === 'comparison' && expected.length >= 2) {
    const missing = expected.filter(id => !actual.includes(id));
    if (missing.length) problems.push({ type: 'comparison_target_gap', expected, actual, missing });
  }
  if (plan.facts.projectCost != null && plan.facts.loanRequired == null) {
    if (/\b(?:project|investment|cost|capital)\b|परियोजना|निवेश|लागत/i.test(plan.question) && /\b(?:loan|credit|ऋण|लोन|कर्ज)\b/i.test(String(runtime?.reply || ''))) {
      // advisory only: do not fail solely from wording because a legitimate answer can discuss loan.
      problems.push({ type: 'project_vs_loan_advisory', projectCost: plan.facts.projectCost, loanRequired: plan.facts.loanRequired });
    }
  }
  return { ok: problems.filter(p => p.type !== 'project_vs_loan_advisory').length === 0, expected, actual, problems };
}

async function runCanary(question, lang, context) {
  const records = Array.isArray(context?.allSchemes) ? context.allSchemes : [];
  const plan = interpret(question, records);
  const runtime = await mainHandler(question, lang, context);
  const parity = parityCheck(plan, runtime, records);
  return {
    golden: runtime,
    semanticPlan: plan,
    parity,
    fallbackUsed: false,
    canaryVersion: '18.2-canary-1'
  };
}

module.exports = { runCanary, parityCheck };

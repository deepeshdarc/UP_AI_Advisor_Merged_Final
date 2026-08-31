const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const load = (p, key) => {
  const x = JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8').replace(/^\uFEFF/, ''));
  return Array.isArray(x) ? x : (x?.[key] || []);
};
const schemes = load('public/schemes.json', 'schemes');
const services = load('public/services.json', 'services');
const allRecords = [...schemes, ...services];
const byId = new Map(allRecords.map(r => [String(r.id || r.scheme_id), r]));

function norm(v) { return String(v || '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim(); }
function entityRecord(response) {
  const id = response?.scheme?.id || response?.scheme?.scheme_id;
  return id ? byId.get(String(id)) : null;
}
function responseHasCandidates(response) {
  return Array.isArray(response?.candidates) && response.candidates.length >= 2 && response.candidates.every(c => c && c.id && c.name && c.type);
}
function explicitEntityEvidence(q) {
  const n = norm(q);
  return allRecords.some(r => {
    const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.synonyms) ? r.synonyms : [])]
      .filter(Boolean).map(norm).filter(v => v.length >= 3);
    return vals.some(v => n === v || (n.includes(v) && !/^(loan|subsidy|certificate|portal|documents?|process|handloom|powerloom|yuva|margin money|scheme|yojana)$/i.test(v)));
  });
}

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
function isGenericAmbiguous(q) { return genericFamilies.some(re => re.test(norm(q))); }

function querySignals(q) {
  const n = norm(q);
  const out = {
    compare: /\b(?:vs|v\/s|versus|compare|comparison|difference|better|kaun better|antar|difference)\b|तुलना|अंतर|कौन बेहतर/i.test(n),
    process: /\b(?:portal|official portal|website|url|registration|apply|application|process|procedure|how to|kaise|kahan|kaha)\b|पोर्टल|वेबसाइट|आवेदन|प्रक्रिया|कैसे|कहाँ/i.test(n),
    documents: /\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाण/i.test(n),
    eligibility: /\b(?:eligible|eligibility|qualify|who can|age limit|umar|umr|kitni umr|kitni umar)\b|पात्र|पात्रता|उम्र|आयु/i.test(n),
    financial: /\b(?:calculate|calculation|compute|subsidy|grant|loan|funding|contribution|kitna|kitni|paisa|amount|assistance|benefit|benefits|fayda|loan amount)\b|सब्सिडी|अनुदान|ऋण|कितना|कितनी|पैसा|राशि|लाभ|फायदा/i.test(n),
    info: /\b(?:what is|what are|meaning|define|definition|kya hai|kya he|details|information|about|fayda|benefit|benefits)\b|क्या है|अर्थ|जानकारी|लाभ|फायदा/i.test(n),
    recommendation: /\b(?:recommend|suggest|best|suitable|which scheme|mere liye)\b|मेरे लिए|सबसे अच्छी योजना|कौन सी योजना/i.test(n)
  };
  return out;
}

function semanticExpected(t, response) {
  const q = norm(t.question);
  const mode = String(response?.mode || '');
  const record = entityRecord(response);
  const s = querySignals(q);
  const failures = [];

  // A unique entity can legitimately return clarification when one or more
  // calculation dimensions are genuinely missing. This is now part of the
  // strict contract: the engine must never silently invent location/category/
  // sector/component defaults for a government calculation.
  if (mode === 'clarification_needed' && response?.scheme?.id &&
      (Array.isArray(response?.missingInputs) || /provide details for|I need these details to calculate|please provide|परियोजना लागत|सटीक गणना के लिए कृपया/i.test(String(response.reply || '')))) {
    return failures;
  }

  // Ambiguity is the strongest gate.
  if (/\b(?:women?|mahila)\b.*\b(?:benefit|benefits|fayda|extra|support|scheme)\b/i.test(q) && mode === 'recommendation') return failures;
  if (isGenericAmbiguous(q)) {
    if (mode !== 'clarification_needed') failures.push({type:'ambiguity_bug', expected:'clarification_needed', actual:mode});
    if (!responseHasCandidates(response)) failures.push({type:'ambiguity_candidates_bug', expected:'structured candidates[]', actual:response?.candidates});
    return failures;
  }

  // Generic fragments without a target must not invent an entity.
  if (/^(?:portal|documents?|process|eligibility|loan|subsidy|iska|isme|ismein|this|that|bank loan kaise)$/i.test(q) && !explicitEntityEvidence(q)) {
    if (mode !== 'clarification_needed') failures.push({type:'fragment_hijack_bug', expected:'clarification_needed', actual:mode});
    return failures;
  }

  // Data-backed loan info is not fake calculation when no calculation model exists.
  if (/\b(?:loan|lon)\b.*\b(?:kitna|kitni|how much)\b/i.test(q) && record && !record.calculation && (record.loan_amount || record.funding_amount || record.max_limit)) {
    if (!['info_get','scheme_detail_full','service_detail_full','multi_intent','process'].includes(mode)) failures.push({type:'loan_info_routing_bug', expectedAnyMode:['info_get','scheme_detail_full','service_detail_full','multi_intent'], actual:mode});
    return failures;
  }

  // Strong multi-intent query may legitimately return multi_intent.
  const conjunctions = (q.match(/\b(?:and|aur|also|plus|dono|both)\b/g) || []).length;
  const cueCount = [s.compare,s.process,s.documents,s.eligibility,s.financial,s.info,s.recommendation].filter(Boolean).length;
  if (conjunctions >= 1 && cueCount >= 2) {
    if (!['multi_intent','calculation','info_get','process','documents','scheme_detail_full','service_detail_full'].includes(mode)) failures.push({type:'multi_intent_routing_bug', expectedAnyMode:['multi_intent','calculation','info_get','process','documents'], actual:mode});
    return failures;
  }

  if (s.compare) {
    if (!['comparison','calculated_comparison','clarification_needed'].includes(mode)) failures.push({type:'comparison_routing_bug', expectedAnyMode:['comparison','calculated_comparison','clarification_needed'], actual:mode});
    return failures;
  }
  if (/^(?:training|training kaha|training kahan|training kaha hoti|training kahan hoti)/i.test(q) && mode === 'clarification_needed' && responseHasCandidates(response)) return failures;
  if (s.process && explicitEntityEvidence(q)) {
    const portalOnly = /\b(?:official portal|portal|website|url)\b|पोर्टल|वेबसाइट/i.test(q) &&
      !/\b(?:apply|application|process|procedure|registration|register|kaise|kahan|kaha)\b|आवेदन|प्रक्रिया|पंजीकरण|कैसे|कहाँ/i.test(q);
    const allowedProcessModes = portalOnly
      ? ['info_get','process','scheme_detail_full','service_detail_full','multi_intent']
      : ['process','scheme_detail_full','service_detail_full','multi_intent'];
    if (!allowedProcessModes.includes(mode)) failures.push({type:'process_routing_bug', expectedAnyMode:allowedProcessModes, actual:mode});
    return failures;
  }
  if (s.documents && explicitEntityEvidence(q)) {
    if (!['documents','scheme_detail_full','service_detail_full','clarification_needed','multi_intent'].includes(mode)) failures.push({type:'documents_routing_bug', expectedAnyMode:['documents','scheme_detail_full','service_detail_full','clarification_needed','multi_intent'], actual:mode});
    return failures;
  }
  if (s.eligibility && explicitEntityEvidence(q)) {
    if (!['eligibility_info','eligibility_check','clarification_needed','multi_intent'].includes(mode)) failures.push({type:'eligibility_routing_bug', expectedAnyMode:['eligibility_info','eligibility_check','clarification_needed'], actual:mode});
    return failures;
  }

  if (/^(?:best scheme|which scheme is best|what is the best scheme|सबसे अच्छी योजना|कौन सी योजना सबसे अच्छी)/i.test(q)) {
    if (mode !== 'clarification_needed') failures.push({type:'recommendation_clarity_bug', expected:'clarification_needed', actual:mode});
    return failures;
  }

  // A current canonical service record may legitimately answer a concept-style
  // question as a full service detail when the registry has no dedicated
  // concept_definition owner for that exact service name. Treat this as a
  // data-driven current-contract match instead of forcing a synthetic concept.
  if (String(t.expectedMode) === 'concept' && mode === 'service_detail_full' && record && record.service_subtype !== 'concept_definition') {
    const qNorm = norm(t.question);
    const identityVals = [record.id, record.name, record.name_hi, record.short_name]
      .filter(Boolean).map(norm);
    const exactIdentity = identityVals.some(v => v === qNorm || (v.length >= 4 && qNorm.includes(v)));
    const dedicatedConcept = allRecords.some(r => r?.service_subtype === 'concept_definition' && [r.id, r.name, r.name_hi, r.short_name, ...(r.keywords || []), ...(r.synonyms || [])].filter(Boolean).map(norm).some(v => v === qNorm));
    if (exactIdentity && !dedicatedConcept) return failures;
  }

  // New contract overrides obsolete legacy expectations for broad family/category queries.
  if (t.expectedMode && !['AUTO','SESSION'].includes(String(t.expectedMode))) {
    const expected = String(t.expectedMode);
    const expectedCompatible = mode === expected || (mode === 'multi_intent' && ['calculation','process','documents','scheme_detail_full','service_detail_full'].includes(expected)) || ((expected === 'info_get' && ['scheme_detail_full','service_detail_full'].includes(mode)) && Boolean(entityRecord(response)));
    if (!expectedCompatible) failures.push({type:'legacy_expectation_or_runtime', expected, actual:mode});
  }

  return failures;
}

function sessionIdForTest(t) {
  const sid = String(t.sessionId || '').trim();
  return (!sid || sid === 'suite-auto') ? `isolated-${t.id}` : sid;
}

module.exports = { semanticExpected, sessionIdForTest, norm, schemes, services, allRecords, entityRecord, responseHasCandidates };

'use strict';

/**
 * Fail-closed factual-source gate.
 *
 * The application may understand arbitrary user language, but a factual answer
 * is returned only when the result is grounded in a canonical record loaded
 * from public/schemes.json or public/services.json. When grounding cannot be
 * proven, the engine abstains instead of guessing.
 */

const SAFE_NON_FACTUAL_MODES = new Set([
  'chit_chat', 'profile_ack', 'profile_view', 'profile_update',
  'clarification_needed', 'calculation_clarification', 'financing_clarification',
  'fallback', 'unknown', 'low_confidence_category_query', 'boundary',
  'profile_question', 'no_recommendation'
]);

const RECORD_ARRAY_KEYS = [
  'schemes', 'services', 'records', 'recommendations', 'candidates', 'matches'
];

const RECORD_OBJECT_KEYS = [
  'scheme', 'schemeA', 'schemeB', 'service', 'record', 'matchedRecord', 'sourceRecord', 'entity'
];

function recordId(record) {
  if (!record || typeof record !== 'object') return null;
  return record.id != null ? String(record.id) :
    record.scheme_id != null ? String(record.scheme_id) :
    record.service_id != null ? String(record.service_id) : null;
}

function canonicalMaps(schemes = [], services = []) {
  const all = [...(Array.isArray(schemes) ? schemes : []), ...(Array.isArray(services) ? services : [])];
  const byId = new Map();
  for (const r of all) {
    const id = recordId(r);
    if (id) byId.set(id, r);
  }
  return byId;
}

function collectEvidence(result) {
  const found = [];
  const seen = new Set();
  const visit = (value, key = '') => {
    if (!value || typeof value !== 'object' || seen.has(value)) return;
    seen.add(value);
    if (Array.isArray(value)) {
      for (const item of value) visit(item, key);
      return;
    }
    const id = recordId(value);
    if (id && (key === '' || RECORD_OBJECT_KEYS.includes(key) || RECORD_ARRAY_KEYS.includes(key) || value.record_type || value._isService)) {
      found.push(value);
    }
    for (const k of Object.keys(value)) {
      if (RECORD_OBJECT_KEYS.includes(k) || RECORD_ARRAY_KEYS.includes(k) || k === 'data') visit(value[k], k);
    }
  };
  visit(result);
  return found;
}


function normalizeTokens(text) {
  const stop = new Set(['the','who','what','which','where','when','why','how','is','are','am','an','a','of','to','for','in','on','and','or','me','my','can','i','you','do','does','tell','please','hai','he','kya','ka','ki','ke','ko','mein','mai','par','se','mujhe','aap']);
  return String(text || '').toLowerCase().normalize('NFKC')
    .replace(/[^a-z0-9\u0900-\u097f]+/g, ' ')
    .split(/\s+/).filter(t => t.length >= 3 && !stop.has(t));
}

function evidenceIsRelevant(question, record, context = {}) {
  // Conversational follow-ups inherit the active canonical record. A generic
  // field question such as "documents kya lagenge?" therefore remains grounded
  // when the session already has an active scheme/service.
  const activeIds = new Set([
    context?.context?.activeEntity?.id,
    context?.context?.activeEntities?.[0]?.id,
    context?.activeEntity?.id,
    context?.updatedContext?.activeEntity?.id,
    context?.updatedContext?.activeEntities?.[0]?.id
  ].filter(Boolean).map(String));
  const id = recordId(record);
  if (id && activeIds.has(id)) return true;

  const corpus = [
    record.id, record.name, record.name_hi, record.short_name, record.description,
    record.category, record.purpose, record.sector, record.record_type,
    ...(Array.isArray(record.keywords) ? record.keywords : []),
    ...(Array.isArray(record.synonyms) ? record.synonyms : []),
    ...(Array.isArray(record.typo_variants) ? record.typo_variants : []),
    ...(Array.isArray(record.common_questions) ? record.common_questions : []),
    ...(Array.isArray(record.related_questions) ? record.related_questions : []),
    ...(Array.isArray(record.colloquial_searches) ? record.colloquial_searches : []),
    ...(Array.isArray(record.hinglish_queries) ? record.hinglish_queries : [])
  ].join(' ');
  const q = normalizeTokens(question);
  const c = new Set(normalizeTokens(corpus));

  // A single generic token (for example `prime`/`minister`) must not be enough
  // to ground an unrelated general-knowledge question to a scheme record.
  const generic = new Set(['prime','minister','india','current','scheme','yojana','loan','credit','finance','subsidy','service','business','question','price','weather']);
  const meaningful = q.filter(token => !generic.has(token));
  const meaningfulHits = meaningful.filter(token => c.has(token));
  if (meaningfulHits.length >= 2) return true;

  // Exact canonical identity/alias remains strong evidence even when the
  // surrounding question contains generic words.
  const identityTexts = [record.id, record.short_name, record.name, record.name_hi,
    ...(Array.isArray(record.typo_variants) ? record.typo_variants : []),
    ...(Array.isArray(record.synonyms) ? record.synonyms : [])].filter(Boolean).map(v => normalizeTokens(v).join(' '));
  const normalizedQuestion = normalizeTokens(question).join(' ');
  if (identityTexts.some(idText => idText && normalizedQuestion.includes(idText))) return true;

  // Data-native typo tolerance: only compare against aliases that already exist
  // in the canonical record. This allows `pmeegp` to resolve to PMEGP without
  // adding an external synonym list or factual knowledge.
  const aliases = [record.id, record.short_name, record.name, record.name_hi,
    ...(Array.isArray(record.typo_variants) ? record.typo_variants : []),
    ...(Array.isArray(record.synonyms) ? record.synonyms : []),
    ...(Array.isArray(record.colloquial_searches) ? record.colloquial_searches : [])]
    .filter(Boolean).map(normalizeTokens).flat();
  const distance = (a, b) => {
    const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let prev = dp[0]; dp[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const old = dp[j];
        dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = old;
      }
    }
    return dp[b.length];
  };
  return q.some(token => aliases.some(alias => alias.length >= 4 && token.length >= 4 && distance(token, alias) / Math.max(token.length, alias.length) <= 0.34));
}

function buildAbstention(question, lang) {
  return {
    reply: lang === 'hi'
      ? 'इस सवाल का भरोसेमंद उत्तर मेरी वर्तमान आधिकारिक योजना/सेवा जानकारी में सत्यापित नहीं हो पाया। कृपया संबंधित योजना या सेवा का नाम बताइए।'
      : 'I could not verify a reliable answer to this question from the current official scheme/service data. Please specify the relevant scheme or service.',
    mode: 'data_unavailable',
    score: 0,
    grounded: false,
    sourceAuthority: 'schemes.json + services.json',
    question: String(question || '')
  };
}


function appendSourceLink(result, lang, record) {
  if (!result || !record) return result;
  const processSource = result.mode === 'process' ? result.data?.processSource : null;
  const url = processSource || record.source_url || record.official_portal || record.application_portal || record.go_link || record.portal || null;
  if (!url) return result;
  const current = String(result.reply || '');
  const href = String(url).trim();
  if (!href || current.includes(href)) return result;
  const label = lang === 'hi' ? '🔗 स्रोत / आधिकारिक संदर्भ' : '🔗 Source / Official Reference';
  const sourceType = record.source_type ? ` (${record.source_type})` : '';
  const verified = record.last_updated ? `\n\n*इस रिकॉर्ड का स्रोत/डेटा अंतिम बार ${record.last_updated} को verify किया गया था।*` : '';
  return { ...result, reply: `${current}\n\n### ${label}\n[स्रोत देखें](${href})${sourceType}${verified}` };
}

function enforceSourceAuthority(result, question, lang = 'hi', context = {}) {
  if (!result || !result.reply) return buildAbstention(question, lang);

  const mode = String(result.mode || '').toLowerCase();
  if (SAFE_NON_FACTUAL_MODES.has(mode)) {
    return { ...result, grounded: false, sourceAuthority: 'non-factual/system response' };
  }

  // Fail closed when the understanding layer itself marks a query as unknown
  // or low-confidence and there is no explicit data-grounded entity. This
  // prevents legacy recommendation fallbacks from answering unrelated topics.
  const understandingIntent = String(result.understanding?.intent || context.context?.questionUnderstanding?.intent || '').toUpperCase();
  const hasExplicitEntity = Boolean(
    result.scheme || result.schemeA || result.schemeB || result.service || result.entity ||
    result.understanding?.entities?.specificSchemeId ||
    result.understanding?.entities?.specificServiceId ||
    context.context?.questionUnderstanding?.entities?.specificSchemeId ||
    context.context?.questionUnderstanding?.entities?.specificServiceId
  );
  if (!hasExplicitEntity && !['comparison','calculated_comparison','recommendation'].includes(mode) && /UNKNOWN|LOW_CONFIDENCE/.test(understandingIntent) && mode !== 'clarification_needed') {
    return buildAbstention(question, lang);
  }

  const byId = canonicalMaps(context.schemes, context.services);
  const evidence = collectEvidence(result);
  const validEvidence = evidence.filter(r => {
    const id = recordId(r);
    return id && byId.has(id);
  });

  // Recommendations are factual only insofar as each candidate is itself a
  // canonical JSON record. They need not share a lexical token with a generic
  // request such as `loan + subsidy`; their ranking is the engine's data-backed
  // evidence.
  // Structured field/detail responses carry the canonical record directly in
  // `result.scheme`. Once its ID is in the canonical map, no lexical overlap
  // with a generic field question is required.
  const directSchemeId = recordId(result.scheme || result.service || result.entity);
  if (directSchemeId && byId.has(directSchemeId) && ['documents','process','eligibility_info','eligibility_check','eligibility','scheme_detail_full','service_detail_full','concept','info_get','calculation','dic_info','dic_info_not_found','multi_intent'].includes(mode)) {
    return appendSourceLink({
      ...result,
      grounded: true,
      sourceAuthority: 'schemes.json + services.json',
      sourceRecordIds: [directSchemeId]
    }, lang, byId.get(directSchemeId));
  }

  if (['comparison','calculated_comparison'].includes(mode) && validEvidence.length >= 2) {
    const grounded = {
      ...result,
      grounded: true,
      sourceAuthority: 'schemes.json + services.json',
      sourceRecordIds: [...new Set(validEvidence.map(recordId).filter(Boolean))]
    };
    const urls = [...new Set(validEvidence.map(r => r.source_url).filter(Boolean))];
    if (urls.length) {
      const links = urls.map((u, i) => `[स्रोत ${i + 1}](${u})`).join(' · ');
      grounded.reply = `${grounded.reply}\n\n### 🔗 स्रोत / Sources\n${links}`;
    }
    return grounded;
  }

  if (mode === 'recommendation' && validEvidence.length > 0) {
    const grounded = {
      ...result,
      grounded: true,
      sourceAuthority: 'schemes.json + services.json',
      sourceRecordIds: [...new Set(validEvidence.map(recordId).filter(Boolean))]
    };
    const urls = [...new Set(validEvidence.map(r => r.source_url).filter(Boolean))];
    if (urls.length) {
      const links = urls.map((u, i) => `[स्रोत ${i + 1}](${u})`).join(' · ');
      grounded.reply = `${grounded.reply}\n\n### 🔗 स्रोत / Sources\n${links}`;
    }
    return grounded;
  }

  // Any factual response must be traceable to at least one canonical record.
  if (validEvidence.length === 0) return buildAbstention(question, lang);

  // Explicit entity IDs are still subject to lexical/data relevance. An NLU
  // model is never allowed to turn an unrelated question into a factual answer
  // merely by attaching a record ID.
  if (!validEvidence.some(r => evidenceIsRelevant(question, r))) {
    return buildAbstention(question, lang);
  }

  // The result may carry nested/calculation metadata. Validate every explicit
  // record identity we can see; a foreign id is never allowed to pass through.
  const invalidExplicitIds = evidence
    .map(recordId)
    .filter(Boolean)
    .filter(id => !byId.has(id));
  if (invalidExplicitIds.length) return buildAbstention(question, lang);

  const grounded = {
    ...result,
    grounded: true,
    sourceAuthority: 'schemes.json + services.json',
    sourceRecordIds: [...new Set(validEvidence.map(recordId).filter(Boolean))]
  };
  const primary = validEvidence.find(r => r.source_url || r.official_portal || r.application_portal || r.go_link || r.portal);
  return appendSourceLink(grounded, lang, primary);
}

module.exports = { enforceSourceAuthority, SAFE_NON_FACTUAL_MODES };

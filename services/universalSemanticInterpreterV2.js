'use strict';

// Universal Semantic Interpreter V2 — read-only shadow layer.
// No scheme-specific business logic, no scheme IDs/names hard-coded.
// It interprets a question into entities, intents, facts, ambiguity and tracks.

const GENERIC_TERMS = new Set([
  'scheme','schemes','yojana','yojnaye','plan','plans','loan','loans','credit','subsidy',
  'grant','funding','finance','financial','assistance','support','benefit','benefits',
  'business','enterprise','enterprises','training','skill','project','investment','amount',
  'money','paisa','interest','contribution','share','margin','bank','process','application',
  'portal','website','url','documents','document','proof','eligibility','eligible','category',
  'sector','manufacturing','service','export','marketing','cfc','cluster','spv','odop','yuva','youth','micro',
  'ऋण','लोन','क्रेडिट','सब्सिडी','अनुदान','फंडिंग','वित्त','सहायता','प्रशिक्षण','व्यवसाय',
  'परियोजना','निवेश','राशि','हिस्सा','योगदान','मार्जिन','पोर्टल','प्रक्रिया','आवेदन','दस्तावेज',
  'पात्रता','लाभ','निर्यात','विपणन','क्लस्टर','योजना','स्कीम'
]);

const INTENT_PATTERNS = [
  ['COMPARE', /\b(?:vs|v\/s|versus|compare|comparison|difference|different|fark|faraq|better|which\s+is\s+better)\b|तुलना|अंतर|फर्क|बनाम|कौन\s+बेहतर/i],
  ['ELIGIBILITY', /\b(?:eligible|eligibility|qualify|qualification|who\s+can|can\s+i|age\s+limit|minimum\s+age|maximum\s+age|patra|patrata)\b|पात्र|पात्रता|योग्य|उम्र|आयु/i],
  ['DOCUMENTS', /\b(?:documents?|papers?|proof|kagaz|kaagaz|paperwork)\b|दस्तावेज|कागजात|कागज|प्रमाण/i],
  ['PROCESS', /\b(?:process|procedure|how\s+to\s+apply|application\s+process|apply|registration|register|kaise\s+apply|kaise\s+lein|kaise\s+milega|kaise\s+mile)\b|आवेदन|प्रक्रिया|पंजीकरण/i],
  ['PORTAL', /\b(?:official\s+portal|portal|website|url|official\s+site|official\s+link)\b|पोर्टल|वेबसाइट|यूआरएल|लिंक/i],
  ['CALCULATION', /\b(?:calculate|calculation|compute|how\s+much|kitna|kitni|paisa|loan\s+amount|subsidy|grant|funding|contribution|margin\s+money|share)\b|गणना|कितना|कितनी|पैसा|ऋण|लोन|सब्सिडी|अनुदान|योगदान|मार्जिन|हिस्सा/i],
  ['RECOMMENDATION', /\b(?:recommend|suggest|best|suitable|which\s+scheme|kaunsi\s+scheme|kaunsi\s+yojana|mere\s+liye|better\s+option)\b|सुझाव|सबसे\s+अच्छी|कौन\s+सी\s+योजना|मेरे\s+लिए/i],
  ['INFO', /\b(?:what\s+is|what\s+are|details|information|about|benefit|benefits|fayda|fayde|kya\s+hai|kya\s+he|matlab|meaning)\b|क्या\s+है|जानकारी|विवरण|लाभ|फायदा|मतलब|अर्थ/i]
];

const TRACK_PATTERNS = [
  ['finance', /\b(?:loan|credit|finance|funding|fund|paisa\s+chahiye|ऋण|लोन|वित्त|पैसा)\b/i],
  ['cfc', /\b(?:cfc|common\s+facility|cluster|साझा\s+सुविधा|क्लस्टर)\b/i],
  ['export', /\b(?:export|exports|exporting|niryat|निर्यात)\b/i],
  ['marketing', /\b(?:marketing|mda|trade\s+fair|exhibition|विपणन|मार्केटिंग|मेला|प्रदर्शनी)\b/i],
  ['training', /\b(?:training|skill|toolkit|प्रशिक्षण|कौशल)\b/i]
];

const FAMILY_PATTERNS = [
  ['ODOP', /\bodop\b|ओडोप/i],
  ['MUKHYAMANTRI', /\b(?:mukhyamantri|mukhya\s+mantri|mukhmantri|mukhyamantry)\b|मुख्यमंत्री/i],
  ['HANDLOOM_POWERLOOM', /\b(?:handloom|powerloom|weaver|bunkar)\b|हथकरघा|पावरलूम|बुनकर/i]
];

function normalize(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[“”‘’]/g, '')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function compact(value) {
  return normalize(value).toLowerCase().replace(/[?!.:,;]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholePhrase(text, phrase) {
  const p = compact(phrase);
  if (!p || p.length < 3) return false;
  return new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(p)}(?=$|[^a-z0-9])`, 'i').test(text);
}

function tokenizedAliases(record) {
  return [
    record.id, record.name, record.name_hi, record.short_name,
    ...(Array.isArray(record.aliases) ? record.aliases : []),
    ...(Array.isArray(record.keywords) ? record.keywords : []),
    ...(Array.isArray(record.colloquial_searches) ? record.colloquial_searches : []),
    ...(Array.isArray(record.hinglish_queries) ? record.hinglish_queries : []),
    ...(Array.isArray(record.typo_variants) ? record.typo_variants : [])
  ].filter(Boolean);
}

function extractEntities(question, records) {
  const text = compact(question);
  const hits = [];
  const seen = new Set();
  // Service/concept records define reusable concepts such as "margin money".
  // Their names must not leak into unrelated scheme matches merely because the
  // same phrase appears as a generic keyword on a scheme.
  const conceptPhrases = new Set(
    records
      .filter(r => r && (r.record_type === 'Service' || r._isService || String(r.type || '').toLowerCase() === 'concept'))
      .flatMap(r => [r.name, r.name_hi, r.short_name, ...(Array.isArray(r.aliases) ? r.aliases : [])])
      .filter(Boolean)
      .map(compact)
      .filter(x => x.length >= 4)
  );
  for (const record of records) {
    if (!record || !record.id) continue;
    let best = 0;
    let matchedBy = null;
    for (const value of tokenizedAliases(record)) {
      const cv = compact(value);
      if (!cv || GENERIC_TERMS.has(cv)) continue;
      const primary = [record.id, record.name, record.name_hi, record.short_name].some(x => compact(x || '') === cv);
      // For scheme/service records, a phrase that is itself the canonical name
      // of a service/concept is not a sufficient scheme identity unless it is
      // also the scheme's primary identity. This prevents "margin money"
      // from turning every scheme that mentions that concept into a target.
      if (!primary && conceptPhrases.has(cv)) continue;
      const acronymLike = /^[a-z]{2,10}(?:-[a-z0-9]{1,8})?$/.test(cv);
      const strongAlias = primary || acronymLike || cv.split(' ').length >= 2;
      if (!strongAlias) continue;
      if (hasWholePhrase(text, cv)) {
        const score = (primary ? 1200 : 600) + cv.length;
        if (score > best) {
          best = score;
          matchedBy = value;
        }
      }
    }
    if (best && !seen.has(record.id)) {
      seen.add(record.id);
      hits.push({
        id: record.id,
        name: record.name || record.name_hi || record.id,
        type: record.service_subtype === 'concept_definition' ? 'concept' : (record.record_type === 'Service' || record._isService ? 'service' : 'scheme'),
        score: best,
        matchedBy
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score);
}

function extractAmounts(question) {
  const q = compact(question);
  const out = [];
  const re = /(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)\s*(lakh|lac|crore|करोड़|करोड़)\b/gi;
  let m;
  while ((m = re.exec(q))) {
    const n = Number(m[1]);
    const unit = /crore|करोड़|करोड़/i.test(m[2]) ? 'crore' : 'lakh';
    const value = unit === 'crore' ? n * 100 : n;
    const left = q.slice(Math.max(0, m.index - 45), m.index);
    const right = q.slice(m.index + m[0].length, Math.min(q.length, m.index + m[0].length + 45));
    const around = `${left} ${right}`;
    const hasLoan = /\b(?:loan|credit|funding|finance|paisa\s+chahiye|ऋण|लोन|कर्ज)\b/i.test(around);
    const hasProject = /\b(?:project|investment|cost|capital|project\s+requirement|परियोजना|निवेश|लागत)\b/i.test(around);
    let kind = 'financial_amount';
    if (hasLoan && !hasProject) kind = 'loan_required';
    else if (hasProject && !hasLoan) kind = 'project_cost';
    else if (hasLoan && hasProject) kind = 'project_and_loan_ambiguous';
    out.push({ value, unit, kind, raw: m[0], index: m.index });
  }
  return out;
}

function extractFacts(question) {
  const q = compact(question);
  const amounts = extractAmounts(question);
  const ageMatch = q.match(/\b(?:age|umar|umr)\s*(?:is|=|hai|है)?\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:saal|years?)\b|उम्र\s*(?:है|:)?\s*(\d{1,3})/i);
  const category = /\b(?:general|सामान्य)\b/i.test(q) ? 'general' : /\b(?:special|sc|st|obc|women|woman|minority|ews|विशेष|महिला)\b/i.test(q) ? 'special' : null;
  const sector = /food[ -]?processing|food manufacturing|processing unit|manufacturing|विनिर्माण|उत्पादन|कारखाना/i.test(q) ? 'manufacturing' : /\bservice\b|सेवा/i.test(q) ? 'service' : null;
  const location = /\b(?:urban|city|शहरी)\b/i.test(q) ? 'urban' : /\b(?:rural|village|ग्रामीण|गांव)\b/i.test(q) ? 'rural' : null;
  const intents = INTENT_PATTERNS.filter(([, re]) => re.test(q)).map(([name]) => name);
  return {
    age: ageMatch ? Number(ageMatch[1] || ageMatch[2] || ageMatch[3]) : null,
    category,
    sector,
    location,
    amounts,
    projectCost: amounts.find(a => a.kind === 'project_cost')?.value ?? null,
    loanRequired: amounts.find(a => a.kind === 'loan_required')?.value ?? null,
    amountAmbiguous: amounts.some(a => a.kind === 'project_and_loan_ambiguous') || amounts.some(a => a.kind === 'financial_amount') && amounts.length === 1 && !/\b(?:project|investment|cost|loan|credit|funding)\b|परियोजना|निवेश|लागत|लोन|ऋण/i.test(q),
    rawIntents: intents
  };
}

function extractIntents(question, facts, entities = []) {
  const q = compact(question);
  const out = INTENT_PATTERNS.filter(([, re]) => re.test(q)).map(([name]) => name);
  const schemeCount = entities.filter(e => e.type === 'scheme').length;
  const conjunctionCompare = /\b(?:aur|and|ya)\b|तुलना|अंतर|फर्क/i.test(q) && schemeCount >= 2;
  if (conjunctionCompare && !out.includes('COMPARE')) out.push('COMPARE');
  if (facts.amounts.length && !out.includes('CALCULATION')) out.push('CALCULATION');
  if (!out.length) out.push('UNKNOWN');
  return [...new Set(out)];
}

function extractTracks(question) {
  return TRACK_PATTERNS.filter(([, re]) => re.test(question)).map(([name]) => name);
}

function familyMatches(question) {
  return FAMILY_PATTERNS.filter(([, re]) => re.test(question)).map(([name]) => name);
}

function determineAction({ entities, families, intents, facts }) {
  const compare = intents.includes('COMPARE');
  if (compare && entities.length < 2) return 'comparison_clarification';
  if (compare) return 'comparison';
  const schemeEntities = entities.filter(e => e.type === 'scheme');
  if (schemeEntities.length > 1) return 'multi_target';
  if (schemeEntities.length === 0 && entities.some(e => e.type === 'concept')) return 'concept_definition';
  if (families.length && entities.length === 0) return 'family_clarification';
  if (facts.amounts.some(a => a.kind === 'project_and_loan_ambiguous')) return 'input_clarification';
  if (intents.includes('CALCULATION')) return 'calculation';
  if (intents.includes('ELIGIBILITY')) return 'eligibility';
  if (intents.includes('DOCUMENTS')) return 'documents';
  if (intents.includes('PORTAL')) return 'portal';
  if (intents.includes('PROCESS')) return 'process';
  if (intents.includes('RECOMMENDATION') || extractTracksFromIntents(intents).length) return 'recommendation';
  if (entities.length === 1) return 'info';
  return 'clarification';
}

function extractTracksFromIntents() { return []; }

function interpret(question, records) {
  const q = normalize(question);
  const entities = extractEntities(q, records);
  const families = familyMatches(q);
  const facts = extractFacts(q);
  const intents = extractIntents(q, facts, entities);
  const tracks = extractTracks(q);
  const action = determineAction({ entities, families, intents, facts });
  return {
    version: '2.0-shadow',
    question: q,
    entities,
    families,
    intents,
    tracks,
    facts,
    action
  };
}

module.exports = { interpret, normalize, compact, extractEntities, extractFacts, extractIntents, extractTracks };

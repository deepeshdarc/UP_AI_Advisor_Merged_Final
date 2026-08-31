/**
 * Universal Semantic Interpreter V1 (SHADOW MODE)
 *
 * Purpose: build a deterministic, registry-driven interpretation of a user
 * question WITHOUT changing the existing mainHandler/calculator behavior.
 *
 * Contract:
 *   question -> entities + intents + facts + ambiguities + answerPlan
 *
 * No scheme-specific IDs/names are embedded here. All identities come from
 * the supplied live registry.
 */

function norm(v) {
  return String(v ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function arr(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (v == null || v === '') return [];
  return [v];
}

function isService(record) {
  return Boolean(record?._isService || record?.record_type === 'Service');
}

function recordId(record) {
  return String(record?.id ?? record?.scheme_id ?? record?.service_id ?? '').trim();
}

function recordName(record) {
  return String(record?.name ?? record?.name_hi ?? record?.scheme_name ?? record?.title ?? recordId(record)).trim();
}

function aliasesFor(record) {
  const values = [
    record?.id,
    record?.name,
    record?.name_hi,
    record?.short_name,
    ...arr(record?.keywords),
    ...arr(record?.synonyms),
    ...arr(record?.colloquial_searches),
    ...arr(record?.hinglish_queries),
    ...arr(record?.typo_variants)
  ].flatMap(arr).filter(Boolean);

  const out = new Set();
  for (const raw of values) {
    const x = norm(raw);
    if (x.length >= 3) out.add(x);
  }
  return [...out];
}

const GENERIC_IDENTITY_WORDS = new Set([
  'scheme','schemes','yojana','yojnaye','yojnayen','plan','plans','policy','policies',
  'programme','program','development','vikas','assistance','support','facility','facilities',
  'centre','center','common','micro','small','state','uttar','pradesh','government',
  'credit','loan','loans','subsidy','grant','funding','finance','business','project','cost',
  'amount','benefit','benefits','process','portal','website','application','apply','documents',
  'document','eligibility','eligible','qualification','interest','rate','money','margin',
  'contribution','share','percentage','help','kaise','kya','hai','he','me','mein','ka','ki','ke',
  'par','liye','mujhe','mere','mera','meri','chahiye','batao','bataiye','kitna','kitni','kitne',
  'paisa','paise','milega','milegi','mil','fayda','fayde','detail','details','aur','or','and',
  'vs','v','versus','compare','comparison','difference','fark','antar','tulana','tulna',
  'better','which','what','how','can','take','get','for','with','from','under','into','this',
  'that','one','some','need','want','please','mujhe','main','mai','hoon','hun','hu'
]);

const CONCEPT_WORDS = new Set([
  'loan','subsidy','grant','funding','finance','credit','money','margin','margin money',
  'documents','document','portal','process','eligibility','interest','benefit','support',
  'scheme','yojana','help','loan amount','business loan'
]);

function canonicalPhrase(value) {
  return norm(value)
    .replace(/\bmukhya\s*-?\s*mantri\b/g, 'mukhyamantri')
    .replace(/\bmukhmantri\b/g, 'mukhyamantri')
    .replace(/\bmukhyamantrii\b/g, 'mukhyamantri')
    .replace(/\bmukhyamantry\b/g, 'mukhyamantri')
    .replace(/\bmulkha\s*-?\s*mantri\b/g, 'mukhyamantri')
    .replace(/मुख्य\s*मंत्री/g, 'मुख्यमंत्री')
    .replace(/\s+/g, ' ')
    .trim();
}

function comparisonCue(q) {
  return /\b(?:vs|v\/s|versus|compare|comparison|difference|fark|antar|tulana|tulna|better)\b|\b(?:aur|ya|and)\b.*\b(?:difference|fark|antar|tulana|tulna)\b|तुलना|अंतर|फर्क|बनाम|के बीच|कौन\s+बेहतर/i.test(q);
}

function detectIntents(q) {
  const text = canonicalPhrase(q);
  const intents = [];
  const add = (name, re) => { if (re.test(text) && !intents.includes(name)) intents.push(name); };

  if (comparisonCue(text)) add('COMPARISON', /(?:^|\s).*/i);
  add('ASK_PORTAL', /\b(?:portal|official portal|website|url|site)\b|पोर्टल|वेबसाइट/i);
  add('ASK_PROCESS', /\b(?:process|procedure|apply|application|registration|how to|kaise|kaise milega|how can i get)\b|प्रक्रिया|आवेदन|पंजीकरण|कैसे/i);
  add('LIST_DOCUMENTS', /\b(?:documents?|papers?|required proof|proofs?)\b|दस्तावेज|कागजात|प्रमाणपत्र/i);
  add('CHECK_ELIGIBILITY', /\b(?:eligible|eligibility|qualify|who can|can i apply|age limit|age required|can i get)\b|पात्र|पात्रता|उम्र सीमा|आयु सीमा|कौन पात्र/i);
  add('CALCULATE', /\b(?:calculate|calculation|compute|how much|subsidy|subsid|grant|loan amount|funding|contribution|margin money|share|percentage|kitna|kitni|kitne|paisa|amount|assistance)\b|गणना|सब्सिडी|अनुदान|ऋण राशि|फंडिंग|योगदान|मार्जिन मनी|हिस्सा|प्रतिशत|राशि|कितना|कितनी/i);
  add('ASK_INTEREST', /\b(?:interest rate|rate of interest|interest)\b|\bब्याज(?: दर)?\b/i);
  add('RECOMMEND', /\b(?:recommend|suggest|best|suitable|mere liye|which scheme|which plan|kaunsi scheme|kaunsi yojana)\b|मेरे लिए|कौन सी योजना|सुझाव|उपयुक्त/i);
  add('INFO_GET', /\b(?:what is|what are|meaning|define|definition|about|details|information|info|benefit|benefits|fayda|fayde|purpose|objective|kya hai|kya he)\b|क्या है|मतलब|अर्थ|जानकारी|लाभ|फायदे|उद्देश्य/i);

  if (intents.includes('COMPARISON')) return intents;
  if (intents.includes('ASK_PORTAL') && !intents.includes('ASK_PROCESS')) return intents;
  if (intents.some(x => ['ASK_PROCESS','ASK_PORTAL','LIST_DOCUMENTS','CHECK_ELIGIBILITY'].includes(x)) && !/\b(?:what is|what are|meaning|define|definition|about|benefit|benefits|fayda|fayde|kya hai|kya he)\b|क्या है|लाभ|जानकारी/i.test(text)) {
    const i = intents.indexOf('INFO_GET'); if (i >= 0) intents.splice(i, 1);
  }
  return intents.length ? intents : ['UNKNOWN'];
}

function parseNumber(value) {
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function extractFacts(q) {
  const text = canonicalPhrase(q);
  const facts = {
    age: null,
    project_cost: null,
    loan_required: null,
    amount: null,
    amount_unit: null,
    category: null,
    sector: null,
    location: null,
    business_stage: null,
    objective: null,
    explicitProjectCost: false,
    explicitLoanRequired: false
  };

  const ageMatch = text.match(/\b(?:age|umar|umr|years old|saal|वर्ष|उम्र|आयु)\s*(?:is|hai|=|:)?\s*(\d{1,3})\b/i) ||
    text.match(/\b(\d{1,3})\s*(?:saal|years?)\s*(?:ka|ki|hoon|hai|old)\b/i);
  if (ageMatch) facts.age = parseNumber(ageMatch[1]);

  const amountMatch = text.match(/(?:₹|rs\.?|inr\s*)\s*([\d,.]+)\s*(lakh|lac|lakhs|crore|crores|cr)?/i) ||
    text.match(/\b([\d,.]+)\s*(lakh|lac|lakhs|crore|crores|cr)\b/i);
  if (amountMatch) {
    facts.amount = parseNumber(amountMatch[1]);
    facts.amount_unit = amountMatch[2] ? norm(amountMatch[2]) : null;
  }

  const projectCue = /\b(?:project\s+(?:cost|investment|requirement)|project\s+hai|project|investment|nivesh|project cost|project investment)\b|परियोजना\s*(?:लागत|निवेश)?|निवेश/i.test(text);
  const loanCue = /\b(?:loan|loan amount|bank loan|business loan|finance|credit|paisa\s+chahiye|loan\s+chahiye)\b|ऋण|लोन|बैंक ऋण|वित्त/i.test(text);

  if (facts.amount != null && projectCue) {
    facts.project_cost = facts.amount;
    facts.explicitProjectCost = true;
  }
  if (facts.amount != null && loanCue && !projectCue) {
    facts.loan_required = facts.amount;
    facts.explicitLoanRequired = true;
  }

  if (!facts.explicitProjectCost && !facts.explicitLoanRequired && facts.amount != null) {
    // Preserve the raw number but never invent its business meaning.
    facts.amount_semantics = 'unknown';
  }

  if (/\bgeneral\b|सामान्य/i.test(text)) facts.category = 'general';
  else if (/\bspecial\b|\bsc\b|\bst\b|\bobc\b|\bwoman|women\b|महिला|विशेष/i.test(text)) facts.category = 'special';

  if (/manufactur(?:e|ing)|उत्पादन|निर्माण/i.test(text)) facts.sector = 'manufacturing';
  else if (/service|सेवा/i.test(text)) facts.sector = 'service';

  if (/\burban\b|शहरी/i.test(text)) facts.location = 'urban';
  else if (/\brural\b|ग्रामीण/i.test(text)) facts.location = 'rural';

  if (/\b(?:new|start|starting|startup|naya|nayi|shuru|begin)\b|नया व्यवसाय|शुरू/i.test(text)) facts.business_stage = 'new';
  else if (/\b(?:existing|expansion|expand|existing unit)\b|विस्तार|मौजूदा इकाई/i.test(text)) facts.business_stage = 'existing';

  if (/\b(?:loan|finance|credit|funding)\b|लोन|ऋण|वित्त|फंडिंग/i.test(text)) facts.objective = 'financing';
  else if (/\bcfc\b|common facility|कंमन facility/i.test(text)) facts.objective = 'cfc';
  else if (/\bexport|निर्यात\b/i.test(text)) facts.objective = 'export';
  else if (/\bmarketing|mda|fair|exhibition|मार्केटिंग|मेला|प्रदर्शनी/i.test(text)) facts.objective = 'marketing';
  else if (/\btraining|skill|toolkit|प्रशिक्षण|कौशल|टूलकिट/i.test(text)) facts.objective = 'training';

  return facts;
}

function buildRegistry(records) {
  return (Array.isArray(records) ? records : [])
    .filter(r => recordId(r))
    .map(raw => ({
      raw,
      id: recordId(raw),
      name: recordName(raw),
      type: isService(raw) ? 'service' : 'scheme',
      aliases: aliasesFor(raw)
    }));
}

function isConceptLike(entry) {
  const name = norm(entry.name);
  if (entry.type !== 'service') return false;
  if (CONCEPT_WORDS.has(name)) return true;
  return CONCEPT_WORDS.has(entry.id.toLowerCase()) || /\b(?:loan|subsidy|grant|margin|document|portal|process|eligibility)\b/i.test(name);
}

function findExactEntities(question, registry) {
  const q = canonicalPhrase(question);
  const ownerMap = new Map();
  for (const entry of registry) {
    for (const rawAlias of entry.aliases) {
      const a = canonicalPhrase(rawAlias);
      if (!a || a.length < 3) continue;
      const set = ownerMap.get(a) || new Set();
      set.add(entry.id);
      ownerMap.set(a, set);
    }
  }

  const found = new Map();
  for (const entry of registry) {
    for (const alias of entry.aliases) {
      const a = canonicalPhrase(alias);
      if (!a || a.length < 3) continue;
      const genericSingle = a.split(/\s+/).length === 1 && GENERIC_IDENTITY_WORDS.has(a);
      const sharedAlias = (ownerMap.get(a)?.size || 0) > 1;
      // A shared identity token (e.g. a family label) is not an exact
      // canonical scheme identity. It must remain available for ambiguity
      // analysis rather than silently selecting multiple schemes.
      if (genericSingle || sharedAlias) continue;
      const re = new RegExp(`(^|[^a-z0-9\\u0900-\\u097f])${a.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?=$|[^a-z0-9\\u0900-\\u097f])`, 'i');
      if (re.test(q)) {
        const score = a.split(/\s+/).length * 100 + a.length;
        const prev = found.get(entry.id);
        if (!prev || score > prev.score) found.set(entry.id, { ...entry, score, alias: a });
      }
    }
  }
  return [...found.values()].sort((a,b) => b.score - a.score);
}

function detectFamilies(question, registry) {
  const q = canonicalPhrase(question);
  const tokenSet = new Set(q.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean));
  const familySignals = [];
  for (const entry of registry.filter(x => x.type === 'scheme')) {
    const salient = [...new Set(entry.aliases.flatMap(a => a.split(/\s+/).filter(Boolean)))].filter(t => t.length >= 4 && !GENERIC_IDENTITY_WORDS.has(t));
    const matched = salient.filter(t => tokenSet.has(t));
    if (matched.length >= 1) familySignals.push({ entry, matched, score: matched.length });
  }
  const grouped = new Map();
  for (const x of familySignals) {
    const key = x.matched[0];
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(x);
  }
  const out = [];
  for (const [token, items] of grouped.entries()) {
    if (items.length > 1) out.push({ token, candidates: items.sort((a,b)=>b.score-a.score).slice(0,8).map(x=>x.entry) });
  }
  return out;
}

function scoreTrackCandidate(entry, facts, intents, question) {
  const r = entry.raw || {};
  const corpus = [entry.name, ...entry.aliases, r.category, r.category_hi, r.description, r.description_hi, ...arr(r.keywords), ...arr(r.target_beneficiaries), ...arr(r.activities_covered)].filter(Boolean).map(norm).join(' ');
  let score = 0;
  const has = (re) => re.test(corpus);
  if (facts.objective === 'financing' || facts.loan_required != null) {
    if (has(/credit|loan|finance|funding|ऋण|लोन|वित्त|क्रेडिट/)) score += 30;
    if (r.calculation) score += 10;
  }
  if (facts.objective === 'cfc') {
    if (has(/cfc|common facility|cluster|क्लस्टर/)) score += 35;
  }
  if (facts.objective === 'export') {
    if (has(/export|exporter|port|air freight|cargo|निर्यात/)) score += 30;
  }
  if (facts.objective === 'marketing') {
    if (has(/marketing|mda|fair|exhibition|promotion|मार्केटिंग|मेला|प्रदर्शन/)) score += 30;
  }
  if (facts.objective === 'training') {
    if (has(/training|skill|toolkit|प्रशिक्षण|कौशल|टूलकिट/)) score += 30;
  }
  if (intents.includes('CHECK_ELIGIBILITY') && r.eligibility) score += 8;
  if (intents.includes('ASK_PROCESS') && (r.application_process || r.process)) score += 6;
  if (intents.includes('ASK_PORTAL') && (r.official_portal || r.application_portal || r.go_link)) score += 6;
  if (intents.includes('CALCULATE') && r.calculation) score += 10;
  if (facts.sector && corpus.includes(facts.sector)) score += 7;
  if (facts.location && corpus.includes(facts.location)) score += 4;
  if (facts.category && corpus.includes(facts.category)) score += 4;
  if (/\b(?:odop)\b/i.test(question) && has(/odop|one district one product/)) score += 5;
  return score;
}

function buildAnswerPlan({ explicitEntities, facts, intents, registry, question }) {
  const plan = [];
  if (intents.includes('COMPARISON')) {
    const schemeEntities = explicitEntities.filter(x => x.type === 'scheme' && !isConceptLike(x));
    if (schemeEntities.length >= 2) {
      return schemeEntities.slice(0, 6).map(x => ({
        action: 'compare',
        entityId: x.id,
        entityName: x.name,
        intents: ['COMPARISON'],
        facts
      }));
    }
  }

  const usableExplicit = explicitEntities.filter(x => x.type === 'scheme' && !isConceptLike(x));
  if (usableExplicit.length) {
    for (const entity of usableExplicit) {
      plan.push({
        action: 'execute_existing_handlers',
        entityId: entity.id,
        entityName: entity.name,
        intents: intents.filter(x => x !== 'UNKNOWN'),
        facts
      });
    }
    return plan;
  }

  const candidates = registry
    .filter(x => x.type === 'scheme')
    .map(entry => ({ entry, score: scoreTrackCandidate(entry, facts, intents, question) }))
    .filter(x => x.score > 0)
    .sort((a,b)=>b.score-a.score)
    .slice(0, 8);

  if (candidates.length) {
    const threshold = candidates[0].score;
    for (const c of candidates.slice(0, 6)) {
      plan.push({
        action: 'recommend_candidate',
        entityId: c.entry.id,
        entityName: c.entry.name,
        score: c.score,
        intents: intents.filter(x=>x!=='UNKNOWN'),
        facts
      });
    }
  }
  return plan;
}

function interpret(question, records = [], context = {}) {
  const q = String(question || '').trim();
  const registry = buildRegistry(records);
  const intents = detectIntents(q);
  const facts = extractFacts(q);
  const explicitEntities = findExactEntities(q, registry);
  const familyAmbiguities = detectFamilies(q, registry);

  const conceptHits = registry.filter(isConceptLike).filter(entry => entry.aliases.some(a => {
    const re = new RegExp(`(^|\\s)${a.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}(?=\\s|$)`, 'i');
    return re.test(canonicalPhrase(q));
  }));

  const ambiguities = [];
  for (const group of familyAmbiguities) {
    const explicitIds = new Set(explicitEntities.map(x=>x.id));
    const remaining = group.candidates.filter(c => !explicitIds.has(recordId(c)));
    if (remaining.length > 1) {
      ambiguities.push({
        type: 'family',
        token: group.token,
        candidates: remaining.slice(0, 6).map(c => ({ id: recordId(c), name: recordName(c) }))
      });
    }
  }

  if (conceptHits.length) {
    ambiguities.push({
      type: 'concept_not_scheme',
      concepts: conceptHits.slice(0, 6).map(x => ({ id: x.id, name: x.name }))
    });
  }

  const comparisonEntities = explicitEntities.filter(x => x.type === 'scheme' && !isConceptLike(x));
  const answerPlan = buildAnswerPlan({ explicitEntities, facts, intents, registry, question: q });

  const activeEntity = context?.activeEntity || context?.context?.activeEntity || null;
  const sameSessionAnchor = activeEntity?.id ? String(activeEntity.id) : null;

  return {
    version: 'V1',
    question: q,
    entities: {
      explicit: explicitEntities.slice(0, 12).map(x => ({ id: x.id, name: x.name, type: x.type, matchedAlias: x.alias })),
      comparison: comparisonEntities.slice(0, 8).map(x => ({ id: x.id, name: x.name }))
    },
    intents,
    facts,
    ambiguities,
    context: {
      activeEntityId: sameSessionAnchor,
      clarificationAware: Boolean(activeEntity?.id || context?.clarificationResumeLock || context?.clarificationContinuation)
    },
    answerPlan
  };
}

module.exports = {
  interpret,
  detectIntents,
  extractFacts,
  buildRegistry
};

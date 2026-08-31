const { getSearchConfig } = require('./searchConfig');
const helpers = require('../utils/helpers');
const { searchAndFilterSchemes, _internal: searchInternal } = require('./search');
const { semanticClassify } = require('./semanticIntent');
const { makePlan } = require('./semanticPlanner');

const norm = v => String(v ?? '').toLowerCase().normalize('NFKC').replace(/[_–—-]+/g,' ').replace(/\s+/g,' ').trim();
const arr = v => Array.isArray(v) ? v : (v == null ? [] : [v]);

const BROAD_FAMILY_IDENTITY_TOKENS = new Set([
  'odop','mukhyamantri','bunkar','weaver','handloom','powerloom','award','awards','training','export','state',
  'पुरस्कार','प्रशिक्षण','निर्यात','बुनकर','हथकरघा','पावरलूम','ओडीओपी','मुख्यमंत्री'
]);

const GENERIC_ENTITY_TOKENS = new Set([
  'scheme','schemes','yojana','yojnaye','yojnayen','plan','plans','loan','loans','credit','subsidy',
  'grant','funding','finance','financial','training','business','enterprise','enterprises','support',
  'benefit','benefits','process','application','applications','eligibility','eligible','project','projects',
  'policy','policies','investment','turnover','rate','share','contribution','amount','money','margin','bank','banks','banking',
  'ऋण','लोन','क्रेडिट','सब्सिडी','अनुदान','फंडिंग','वित्त','प्रशिक्षण','व्यवसाय','उद्यम','लाभ','प्रक्रिया',
  'odop','mukhyamantri','bunkar','weaver','handloom','powerloom','award','awards','export','state',
  'पुरस्कार','निर्यात','बुनकर','हथकरघा','पावरलूम','ओडीओपी','मुख्यमंत्री',
  'आवेदन','पात्रता','परियोजना','निवेश','राशि','हिस्सा','योगदान','मार्जिन','योजना','स्कीम'
]);

function findExactUniqueSchemeIdentity(question, records = []) {
  const q = norm(question);
  const entries = [];
  for (const r of records || []) {
    const id = String(r?.id || r?.scheme_id || '').trim();
    if (!id) continue;
    const values = [r.id, r.name, r.name_hi, r.short_name, ...arr(r.aliases), ...arr(r.typo_variants)]
      .filter(Boolean).map(v => norm(v)).filter(v => v.length >= 4);
    for (const alias of values) entries.push({ id, r, alias });
  }
  const owners = new Map();
  for (const e of entries) {
    if (!owners.has(e.alias)) owners.set(e.alias, new Set());
    owners.get(e.alias).add(e.id);
  }
  const hits = entries.filter(e => {
    if ((owners.get(e.alias)?.size || 0) !== 1) return false;
    const a = e.alias;
    const tokens = a.split(/\s+/).filter(Boolean);
    if (tokens.length === 1 && BROAD_FAMILY_IDENTITY_TOKENS.has(a)) return false;
    const boundary = new RegExp('(?:^|\\s)' + a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$)', 'i');
    return boundary.test(q);
  }).sort((a,b) => b.alias.length - a.alias.length);
  if (!hits.length) return null;
  const h = hits[0];
  return { raw:h.r, id:h.id, name:h.r.name || h.r.scheme_name || h.r.title, type:h.r._isService || h.r.record_type === 'Service' ? 'service' : 'scheme', alias:h.alias };
}

function buildIndex(records = []) {
  return records.map(record => {
    const x = record?._raw || record || {};
    return {
      raw: x,
      id: x.id || x.scheme_id,
      name: x.name || x.scheme_name || x.title,
      type: x._isService || x.record_type === 'Service' ? 'service' : 'scheme',
      aliases: [
        x.id, x.name, x.name_hi, x.short_name,
        String(x.name || '').replace(/\b(?:scheme|yojana|programme|program|policy)\b/gi,' ').replace(/\b(?:19|20)\d{2}\b/g,' ').replace(/\s+/g,' ').trim(),
        String(x.name || '').replace(/\s*\((?:[^)]*)\)\s*/g,' ').replace(/\b(?:19|20)\d{2}\b/g,' ').replace(/\s+/g,' ').trim(),
        String(x.name_hi || '').replace(/(?:योजना|स्कीम|कार्यक्रम|नीति)\s*$/,'').trim(),
        ...arr(x.keywords), ...arr(x.synonyms), ...arr(x.colloquial_searches),
        ...arr(x.hinglish_queries), ...arr(x.typo_variants),
        ...arr(x.related_questions), ...arr(x.common_questions)
      ].filter(Boolean).map(String)
    };
  });
}

function aliasMatches(question, entry) {
  const q = norm(question);
  const matches = [];
  for (const original of entry.aliases) {
    const alias = norm(original);
    if (!alias || alias.length < 3 || !q.includes(alias)) continue;
    const words = alias.split(' ').filter(Boolean);
    // Generic one-word vocabulary must not become an entity identity merely
    // because a record lists it as a keyword. Canonical names/IDs and multi-word
    // aliases still receive their normal high-confidence scores.
    if (words.length === 1 && GENERIC_ENTITY_TOKENS.has(alias)) {
      const canonicalValues = [entry.name, entry.id, entry.raw?.name_hi, entry.raw?.short_name].filter(Boolean).map(norm);
      if (!canonicalValues.includes(alias)) continue;
    }
    const canonical = [entry.name, entry.id, entry.raw?.name_hi, entry.raw?.short_name]
      .filter(Boolean).map(norm).includes(alias);
    // A colloquial alias made only from generic intent words (e.g. "loan chahiye")
    // must never become an entity identity on its own. Canonical names/IDs remain
    // authoritative. This prevents generic queries from being hijacked by a record
    // that happens to list the phrase as a convenience alias.
    if (!canonical && isLowInformationAlias(alias)) continue;
    const exactMultiWord = words.length >= 2;
    const acronym = /^[A-Z][A-Z0-9-]{3,}$/.test(String(original).trim()) || /^[A-Z0-9-]+\d[A-Z0-9-]*$/.test(String(original).trim());
    const queryStop = new Set(['me','mein','mein','in','on','for','the','a','an','and','aur','mujhe','mereko','ke','ki','ka','par','ke','liye','batao','bataiye','kitna','kitni','kitne','how','what','is','kya','hai','he','project','calculation','calculate','subsidy','loan','paisa','paise','amount','funding','grant','assistance']);
    const queryWords = q.split(/\s+/).filter(Boolean).filter(w => !queryStop.has(w));
    const aliasWords = new Set(alias.split(/\s+/).filter(Boolean));
    const covered = queryWords.filter(w => aliasWords.has(w)).length;
    const coverage = queryWords.length ? covered / queryWords.length : 0;
    const exactQuery = q === alias;
    const coverageBonus = Math.round(coverage * 60000);
    const exactBonus = exactQuery ? 1000000 : 0;
    const score = exactBonus + (canonical ? 100000 : exactMultiWord ? 20000 : acronym ? 5000 : 0)
      + coverageBonus + alias.length;
    matches.push({ alias, original, score });
  }
  return matches.sort((a,b)=>b.score-a.score);
}

function compactSemantic(text) {
  const stop = new Set(['me','mein','main','mai','in','on','for','the','a','an','and','aur','ke','ki','ka','par','liye','with','of','to','from','kya','hai','he','ho','batao','bataiye','please','mujhe','mereko','mujhe','chahiye','chahiye','need','needed','want','wants','wanted','batao','bataiye','kitna','kitni','kitne','kaise','kahan','kaha','milega','milega','milega','scheme','yojana','plan']);
  return norm(text).split(/\s+/).filter(Boolean).filter(t=>!stop.has(t)).join(' ');
}

function isLowInformationAlias(alias) {
  const compact = compactSemantic(alias);
  if (!compact) return true;
  const businessDistinctive = compact.split(/\s+/).filter(t => t.length >= 3 && !GENERIC_ENTITY_TOKENS.has(t));
  return businessDistinctive.length === 0;
}

function resolveEntity(question, records = []) {
  const index = buildIndex(records);
  const strong = [];
  for (const entry of index) {
    const matches = aliasMatches(question, entry);
    if (matches.length) strong.push({...entry, bestAlias: matches[0].alias, score: matches[0].score});
  }
  strong.sort((a,b)=>b.score-a.score);
  if (!strong.length) return {best:null, candidates:[]};

  // Exact shared-token ambiguity guard must run before scoring/anchoring.
  const exactSharedTokens = new Set(['cfc','spv','odop','msme']);
  const exactQuestion = norm(question);
  if (exactSharedTokens.has(exactQuestion)) {
    const owners = strong.filter(entry => entry.aliases.some(a => norm(a) === exactQuestion));
    const uniqueOwners = [...new Map(owners.map(e => [e.id, e])).values()];
    if (uniqueOwners.length > 1) return { best: null, candidates: uniqueOwners, ambiguous: true };
  }

  // Generic, data-driven specificity anchor: when the query contains an exact
  // canonical/alias phrase of 2+ words (e.g. "CM YUVA", "ODOP Margin Money"),
  // prefer the record owning that phrase over records matched only by generic
  // shared keywords such as "Yuva" or "Margin Money". This is not a
  // scheme-specific rule; it is evidence hierarchy.
  const qNorm = norm(question);

  // Shared acronyms/labels are evidence, not unique entity identity. When the
  // exact user token is owned by multiple records (for example CFC), keep it
  // ambiguous instead of silently choosing the first/strongest record.
  const sharedEntityTokens = new Set(['cfc','spv','odop','msme']);
  if (sharedEntityTokens.has(qNorm)) {
    const owners = index.filter(entry => entry.aliases.some(a => norm(a) === qNorm));
    const uniqueOwners = [...new Map(owners.map(e => [e.id, e])).values()];
    if (uniqueOwners.length > 1) return { best: null, candidates: uniqueOwners, ambiguous: true };
  }

  // Normalized phrase anchoring ignores grammatical glue words such as "me",
  // "kaise", "liye", etc. This makes "ODOP me margin money" resolve to the
  // specific JSON alias "ODOP Margin Money" while preserving broad-family
  // ambiguity for queries like just "Margin Money".
  const qCompact = compactSemantic(question);
  if (qCompact) {
    const compactAnchors = index.map(entry => {
      const aliases = entry.aliases.map(norm).filter(a => a.split(/\s+/).filter(Boolean).length >= 2);
      const exact = aliases.find(a => compactSemantic(a) === qCompact && !isLowInformationAlias(a));
      return exact ? { entry, alias: exact, compactLength: qCompact.length } : null;
    }).filter(Boolean);
    if (compactAnchors.length === 1) {
      const chosen = compactAnchors[0].entry;
      return { best: chosen, candidates: strong.slice(0,6) };
    }
  }
  const anchored = strong.filter(entry => entry.aliases.some(a => {
    const na = norm(a);
    if (!na || na.split(/\s+/).filter(Boolean).length < 2 || na.length < 4 || !qNorm.includes(na)) return false;
    const genericWords = na.split(/\s+/).filter(w => !GENERIC_ENTITY_TOKENS.has(w));
    return genericWords.length >= 1;
  }));
  if (anchored.length) {
    anchored.sort((a,b) => {
      const al = Math.max(...a.aliases.map(x => norm(x)).filter(x => qNorm.includes(x) && x.split(/\s+/).filter(Boolean).length >= 2).map(x => x.length), 0);
      const bl = Math.max(...b.aliases.map(x => norm(x)).filter(x => qNorm.includes(x) && x.split(/\s+/).filter(Boolean).length >= 2).map(x => x.length), 0);
      return (bl - al) || (b.score - a.score);
    });
    const anchorLen = Math.max(...anchored[0].aliases.map(x => norm(x)).filter(x => qNorm.includes(x) && x.split(/\s+/).filter(Boolean).length >= 2).map(x => x.length), 0);
    const sameAnchor = anchored.filter(e => e.aliases.some(a => { const na=norm(a); return qNorm.includes(na) && na.split(/\s+/).filter(Boolean).length>=2 && na.length===anchorLen; }));
    if (sameAnchor.length === 1) return {best: anchored[0], candidates: strong.slice(0,6)};
  }

  // Prefer an exact canonical/multi-word record. Generic single-token terms like
  // "ODOP" are ambiguous when several records contain the same token.
  // Unique explicit structured token/ID anchors outrank shared generic
  // keywords. Example: MYSY is a unique keyword, while Yuva/Powerloom are
  // shared family terms and therefore remain ambiguous.
  const qTokens = qNorm.split(/\s+/).filter(Boolean);
  // Generic multi-token evidence pass. This runs before single-token anchoring so a
  // query such as "solar powerloom" can identify the record that matches both
  // salient business tokens, while a broad "powerloom" query remains ambiguous.
  const evidenceStop = new Set([
    'me','mein','in','on','for','the','a','an','and','aur','mujhe','mereko','ke','ki','ka','par','liye',
    'batao','bataiye','kitna','kitni','kitne','how','what','is','kya','hai','he','project','calculation',
    'calculate','subsidy','subcidy','grant','loan','paisa','paise','amount','funding','assistance','scheme',
    'yojana','plan','service','business','please','tell','give','me','about','chahiye','kaise','kahan','kaha'
  ]);
  const salientTokens = qNorm.split(/\s+/).filter(t => t.length >= 3 && !evidenceStop.has(t) && !GENERIC_ENTITY_TOKENS.has(t));
  if (salientTokens.length >= 1) {
    const evidence = index.map(entry => {
      const fields = entry.aliases.map(a => norm(a)).filter(Boolean);
      const tokens = new Set(fields.flatMap(f => f.split(/\s+/).filter(Boolean)));
      const matched = salientTokens.filter(t => tokens.has(t));
      return { entry, coverage: matched.length / salientTokens.length, matched };
    }).filter(x => x.coverage > 0).sort((a,b) => b.coverage - a.coverage);
    const top = evidence[0], second = evidence[1];
    if (top && top.coverage >= 0.75 && (!second || top.coverage > second.coverage)) {
      const best = top.entry;
      const candidateEntries = evidence.slice(0,6).map(x => x.entry);
      return { best, candidates: candidateEntries };
    }
    if (top && second && Math.abs(top.coverage - second.coverage) < 0.001 && top.coverage >= 0.75) {
      const close = evidence.filter(x => x.coverage >= top.coverage).slice(0,6).map(x => x.entry);
      return { best:null, candidates:close, ambiguous:close.length > 1 };
    }
  }

  const explicitTokenAnchors = [];
  for (const token of qTokens) {
    if (token.length < 3 || GENERIC_ENTITY_TOKENS.has(token)) continue;
    const owners = strong.filter(entry => entry.aliases.some(a => {
      const na = norm(a);
      return na === token || (na.includes(' ') && na.split(/\s+/).length === 1 && na === token);
    }));
    if (owners.length === 1) explicitTokenAnchors.push({token, entry:owners[0]});
  }
  if (explicitTokenAnchors.length) {
    const unique = [...new Map(explicitTokenAnchors.map(x => [x.entry.id, x.entry])).values()];
    if (unique.length === 1) return {best: unique[0], candidates: strong.slice(0,6)};
  }

  // Evidence-ranked token coverage: combine multiple salient query tokens
  // before accepting a single entity. This lets a specific semantic phrase such
  // as "solar powerloom" outrank records that only match "powerloom",
  // while preserving ambiguity for broad family terms.
  const STOP = new Set([
    'me','mein','in','on','for','the','a','an','and','aur','mujhe','mereko','ke','ki','ka','par','liye',
    'batao','bataiye','kitna','kitni','kitne','how','what','is','kya','hai','he','project','calculation',
    'calculate','subsidy','subcidy','grant','loan','paisa','paise','amount','funding','assistance','scheme',
    'yojana','plan','service','business','please','tell','give','me','about','chahiye','chahiye?','kaise','kya'
  ]);
  const salient = qNorm.split(/\s+/).filter(t => t.length >= 3 && !STOP.has(t) && !GENERIC_ENTITY_TOKENS.has(t));
  if (salient.length >= 2) {
    const enriched = strong.map(entry => {
      const aliasCorpus = entry.aliases.map(a => norm(a)).join(' ');
      const matched = salient.filter(token => aliasCorpus.split(/\s+/).includes(token) || aliasCorpus.includes(token));
      const coverage = matched.length / salient.length;
      const phraseHits = entry.aliases.map(a=>norm(a)).filter(a => salient.length >= 2 && salient.every(t => a.includes(t))).length;
      return { ...entry, evidenceScore: entry.score + Math.round(coverage * 90000) + (phraseHits ? 30000 : 0), evidenceCoverage: coverage, evidenceMatched: matched };
    });
    enriched.sort((a,b)=>b.evidenceScore-a.evidenceScore);
    const eTop=enriched[0], eSecond=enriched[1];
    if (eTop && eTop.evidenceCoverage > 0) {
      const margin = eSecond ? eTop.evidenceScore - eSecond.evidenceScore : Infinity;
      const uniquelyCoversMore = !eSecond || eTop.evidenceCoverage > eSecond.evidenceCoverage;
      if (eTop.evidenceCoverage >= 0.75 && (uniquelyCoversMore || margin >= 25000)) {
        return { best: eTop, candidates: enriched.slice(0,6) };
      }
      if (eTop.evidenceCoverage > 0 && eSecond && Math.abs(eTop.evidenceCoverage - eSecond.evidenceCoverage) < 0.001) {
        const close = enriched.filter(x => x.evidenceScore >= eTop.evidenceScore * 0.9).slice(0,6);
        return { best: null, candidates: close, ambiguous: close.length > 1 };
      }
    }
  }

  const best = strong[0];
  const topClass = best.score >= 20000 ? 'strong' : 'token';
  if (topClass === 'strong') {
    const sameStrong = strong.filter(x => x.score >= 20000 && x.score >= best.score * 0.82);
    return sameStrong.length === 1
      ? {best, candidates:strong.slice(0,6)}
      : {best:null, candidates:sameStrong.slice(0,6), ambiguous:true};
  }
  const sameToken = strong.filter(x => x.bestAlias === best.bestAlias || x.score >= best.score * 0.9);
  return sameToken.length === 1
    ? {best, candidates:strong.slice(0,6)}
    : {best:null, candidates:sameToken.slice(0,6), ambiguous:true};
}

function salientTokenEvidence(question, records = []) {
  const q = norm(question);
  const STOP = new Set([
    'me','mein','in','on','for','the','a','an','and','aur','mujhe','mereko','ke','ki','ka','par','liye',
    'batao','bataiye','kitna','kitni','kitne','how','what','is','kya','hai','he','project','calculation',
    'calculate','subsidy','subcidy','grant','loan','paisa','paise','amount','funding','assistance','scheme',
    'yojana','plan','service','business','please','tell','give','me','about','chahiye','kaise','kahan','kaha'
  ]);
  const tokens = q.split(/\s+/).filter(t => t.length >= 3 && !STOP.has(t) && !GENERIC_ENTITY_TOKENS.has(t));
  if (!tokens.length) return null;
  const index = buildIndex(records);
  // Exact multi-word structured alias gets priority over longer descriptive
  // aliases that merely contain the same phrase. Example: a query containing
  // "delayed payment" should prefer a record whose keyword is exactly that
  // phrase over a record whose colloquial phrase is "delayed payment protection".
  const exactPhraseOwners = [];
  for (const entry of index) {
    for (const aliasRaw of entry.aliases) {
      const alias = norm(aliasRaw);
      const words = alias.split(/\s+/).filter(Boolean);
      if (words.length < 2 || alias.length < 4 || !q.includes(alias)) continue;
      const querySalient = words.filter(w => q.split(/\s+/).includes(w) && !STOP.has(w) && !GENERIC_ENTITY_TOKENS.has(w));
      if (querySalient.length >= 2) exactPhraseOwners.push({entry,alias,len:alias.length});
    }
  }
  if (exactPhraseOwners.length) {
    exactPhraseOwners.sort((a,b)=>b.len-a.len);
    const longest=exactPhraseOwners[0].len;
    const same=exactPhraseOwners.filter(x=>x.len===longest);
    const unique=[...new Map(same.map(x=>[x.entry.id,x.entry])).values()];
    if (unique.length===1) return {best:unique[0], candidates:index.filter(e=>e.id!==unique[0].id).slice(0,5).concat(unique), ambiguous:false};
  }

  const scored = index.map(entry => {
    const corpus = entry.aliases.map(a=>norm(a)).flatMap(x=>x.split(/\s+/).filter(Boolean));
    const tokenSet = new Set(corpus);
    const matched = tokens.filter(t => tokenSet.has(t));
    return {entry, coverage: matched.length / tokens.length, matched};
  }).filter(x=>x.coverage>0).sort((a,b)=>b.coverage-a.coverage);
  if (!scored.length) return null;
  const top=scored[0], second=scored[1];
  if (top.coverage >= 0.75 && (!second || top.coverage > second.coverage)) {
    return {best:top.entry,candidates:scored.slice(0,6).map(x=>x.entry),ambiguous:false};
  }
  if (top.coverage >= 0.75 && second && Math.abs(top.coverage-second.coverage)<0.001) {
    return {best:null,candidates:scored.filter(x=>x.coverage===top.coverage).slice(0,6).map(x=>x.entry),ambiguous:true};
  }
  return null;
}

function hasStrongEntityMention(question, entry) {
  if (!entry) return false;
  const q = norm(question);
  const candidates = entry.aliases || [];
  for (const raw of candidates) {
    const a = norm(raw);
    if (!a || a.length < 3 || !q.includes(a)) continue;
    const words = a.split(/\s+/).filter(Boolean);
    if (words.length >= 2) return true;
    if (entry.id && a === norm(entry.id)) return true;
    if (/^[a-z0-9-]{3,12}$/i.test(String(raw)) && !GENERIC_ENTITY_TOKENS.has(a)) return true;
  }
  return false;
}

function extractAge(question) {
  const custom = helpers.extractAge?.(question);
  if (custom !== null && custom !== undefined && Number.isFinite(Number(custom))) return Number(custom);
  const q = String(question || '');
  const patterns = [
    /(?:age|umar|उम्र|आयु)\s*(?:is|hai|है)?\s*(\d{1,3})/i,
    /(?:meri|mera|my)\s+(?:age|umar|उम्र|आयु)\s*(?:is|hai|है)?\s*(\d{1,3})/i,
    /\b(\d{1,3})\s*(?:saal|साल|वर्ष|years?|yrs?)(?:\s*(?:old|ka|ki|ke|का|की|के))?\b/i
  ];
  for (const re of patterns) { const m=q.match(re); if(m) return Number(m[1]); }
  return null;
}

function extractDistrict(question) {
  const q = String(question || '').trim();
  const patterns = [
    /(?:i am|i'm|im|main|mai|मैं)\s+(.+?)\s+(?:se|from|से)\s*(?:hu|hun|hoon|houn|hai|हूँ|हूं|हुन|है)?\s*$/iu,
    /(?:from|से)\s+([\p{L}][\p{L} .'-]{1,60})$/iu,
    /मैं\s+([\p{L}][\p{L} .'-]{1,60})\s+से\s+(?:हूँ|हूं|है)$/iu
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (m && m[1]) {
      const candidate = m[1].trim().replace(/^(?:मैं|main|mai|i am|i'm|im)\s+/i, '').trim();
      if (candidate) return candidate;
    }
  }
  return null;
}

function isProfileViewQuery(q) {
  return /(?:mere|meri|my)\s+(?:profile|details|jankari|info|information)|मेरी\s+(?:प्रोफाइल|जानकारी|डिटेल|विवरण)|मेरे\s+(?:प्रोफाइल|विवरण|डिटेल)/i.test(q);
}

function isProfileUpdateQuery(q, entities) {
  if (isProfileViewQuery(q)) return false;
  if (/\b(?:benefit|benefits|fayda|fayde|advantage|subsidy|loan|interest|scheme|yojana|recommend|best|which)\b|लाभ|फायदा|सब्सिडी|लोन|योजना/i.test(q)) return false;
  if (entities.user_name_to_set || entities.user_district_to_set || entities.explicit_age != null) return true;
  if (entities.user_category && /(?:mera|main|i am|i'm|im|मैं|हम)\b/i.test(q)) return true;
  return false;
}

function normalizeProfileFields(entities) {
  const out = {};
  if (entities.user_name_to_set) out.user_name_to_set = entities.user_name_to_set;
  if (entities.user_district_to_set) out.user_district_to_set = entities.user_district_to_set;
  if (entities.age != null) out.age = entities.age;
  if (entities.user_category) out.user_category = entities.user_category;
  return out;
}

function extractAmount(question) {
  const raw = helpers.extractAmount?.(question);
  const rawAmount = raw && typeof raw === 'object' ? raw.amount : raw;
  if (rawAmount != null && Number.isFinite(Number(rawAmount))) {
    return {amount:Number(rawAmount), amount_unit:(raw && raw.unit) || 'lakh'};
  }

  // Deterministic fallback for Hindi/English monetary expressions. The previous
  // implementation stopped at helpers.extractAmount(), which silently dropped
  // valid Hindi amounts such as "20 लाख" when the helper returned null.
  const q = String(question || '').normalize('NFKC').replace(/,/g, '');
  const patterns = [
    { re: /(\d+(?:\.\d+)?)\s*(?:crore|करोड़|करोड़)/i, mult: 100 },
    { re: /(\d+(?:\.\d+)?)\s*(?:lakh|lac|लाख)/i, mult: 1 },
    { re: /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i, mult: 0.00001 }
  ];
  for (const p of patterns) {
    const m = q.match(p.re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > 0) return { amount:n * p.mult, amount_unit:'lakh' };
  }
  return {amount:null, amount_unit:null};
}

function detectCategory(q) {
  if (/(?:\b(?:sc|st|obc)\b|sc\/st|women|woman|mahila|special|minority|transgender|pwd|विशेष|महिला|अनुसूचित\s+जाति|अनुसूचित\s+जनजाति|अन्य\s+पिछड़ा\s+वर्ग)/i.test(q)) return 'special';
  if (/\bgeneral\b|सामान्य/i.test(q)) return 'general';
  return null;
}

function hasRecommendationCue(q) {
  return /\b(?:recommend|suggest|best|suitable|which scheme|which plan|which loan|for me|best business loan|kaunsi yojana|kaunsi scheme|mere liye)\b|कौन सी योजना|कौन-सी योजना|मेरे लिए|सबसे अच्छी|सुझाव/i.test(q);
}
function hasEligibilityCue(q) { return /\b(?:eligible|eligibility|qualify|who can|who can take|who can get|who can apply|can i|can .*?take|can .*?avail|age limit|age required|kaun le sakta|kaun le sakte|kaun le|kaun apply|kaun pa sakta|le sakta|le sakte|without|bina|nahi\s+hai(?:\s+to)?|need|needs|required|zaroori|chahiye)\b|\bumr\b|\bumar\b|\bkitni\s+umr\b|\bkitni\s+umar\b|\bkitne\s+saal\b|\bkitne\s+sal\b|\u092a\u0924\u094d\u0930|\u092a\u0924\u094d\u0930\u0924\u093e|\u0915\u094c\u0928\s+\u092a\0924\u094d\u0930|\u0909\u092e\u094d\u0930|\u0906\u092f\u0941/i.test(q); }
function hasCalculationCue(q) {
  return /\b(?:calculate|calculation|compute|how much|subsidy|grant|loan amount|funding|contribution|share|percentage|rate|kitna|kitni|hissa|yogdan|गणना|सब्सिडी|अनुदान|फंडिंग|योगदान|हिस्सा|प्रतिशत|राशि)\b|कितना|कितनी|राशि/i.test(q);
}
function hasDirectCalculationCue(q) {
  return /\b(?:calculate|calculation|compute|how much|subsidy|grant|loan amount|funding|contribution|share|percentage|rate|kitna|kitni|hissa|yogdan)\b|गणना|सब्सिडी|अनुदान|ऋण राशि|फंडिंग|योगदान|हिस्सा|प्रतिशत|राशि|कितना|कितनी/i.test(q);
}
function hasCompareCue(q){ return /\b(?:vs|v\/s|versus|compare|comparison|difference|fark|antar|tulna|tulana|better|which is better)\b|\bya\b|\b(?:aur|mein|me)\s+(?:difference|fark|antar|tulna|tulana)\b|तुलना|अंतर|फर्क|बनाम|के बीच|कौन\s+बेहतर/i.test(q); }

// Canonicalize common Hindi/Hinglish orthographic variants for comparison matching.
// We intentionally keep display names unchanged; this is a matching-layer alias only.
function canonicalizeComparisonText(value='') {
  return String(value || '').normalize('NFKC')
    .replace(/\bmukhya[- ]?mantri\b/gi, 'mukhyamantri')
    .replace(/\bmukhmantri\b/gi, 'mukhyamantri')
    .replace(/\bmukhyamantrii\b/gi, 'mukhyamantri')
    .replace(/\bmukhyamantry\b/gi, 'mukhyamantri')
    .replace(/\bmulkha[- ]?mantri\b/gi, 'mukhyamantri')
    .replace(/मुख्य\s*मंत्री/g, 'मुख्यमंत्री')
    .replace(/\s+/g, ' ')
    .trim();
}

// Family-token normalizer used by all semantic/identity layers. The input is
// still user text or registry text; this only canonicalizes common orthographic
// variants and never assigns a scheme ID. Keeping it centralized prevents
// variants such as `mukhya mantri` from degenerating into the generic token
// `mantri`, while exact multi-word registry identities remain comparable.
function normalizeFamilyVariants(value='') {
  return canonicalizeComparisonText(value);
}

function comparisonAliasValues(record) {
  const aliases = [
    record.id, record.name, record.name_hi, record.short_name,
    ...(Array.isArray(record.keywords) ? record.keywords : []),
    ...(Array.isArray(record.colloquial_searches) ? record.colloquial_searches : []),
    ...(Array.isArray(record.hinglish_queries) ? record.hinglish_queries : []),
    ...(Array.isArray(record.typo_variants) ? record.typo_variants : [])
  ].filter(Boolean);
  const joined = canonicalizeComparisonText(record.name || record.name_hi || '');
  if (/\bmukhyamantri\b/i.test(joined) || /मुख्यमंत्री/.test(joined)) aliases.push('mukhyamantri');
  return aliases;
}

// Resolve only the scheme identities explicitly written by the user for a
// comparison. This prevents shared/generic aliases such as `ODOP`, `CFC`, or
// `Margin` from injecting unrelated records into a comparison set.
function resolveExplicitComparisonRecords(question, records = []) {
  const q = canonicalizeComparisonText(norm(question).toLowerCase());
  const qSearch = q.replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ').replace(/\s+/g, ' ').trim();
  const chunks = q
    .split(/\s+(?:vs|v\/s|versus|aur|and|ya|or|और)\s+/i)
    .map(x => x.replace(/\b(?:difference|comparison|compare|antar|tulana|kaun\s+better|which\s+is\s+better|mein|me|kya|batao|bataiye)\b/gi, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  // Build alias ownership once. An alias shared by multiple canonical records
  // is ambiguity evidence, never permission to pick the first record.
  const ownerMap = new Map();
  for (const r of records) {
    if (!r || r._isService || r.record_type === 'Service') continue;
    const aliases = comparisonAliasValues(r);
    for (const raw of aliases) {
      const alias = norm(raw).toLowerCase();
      if (!alias || alias.length < 3) continue;
      const key = alias;
      const set = ownerMap.get(key) || new Set();
      set.add(String(r.id || r.scheme_id));
      ownerMap.set(key, set);
    }
  }

  const resolved = new Map();
  const ambiguous = new Map();
  for (const chunk of chunks.length ? chunks : [q]) {
    const local = [];
    const localAmbiguous = new Set();
    for (const r of records) {
      if (!r || r._isService || r.record_type === 'Service') continue;
      const aliases = comparisonAliasValues(r);
      for (const raw of aliases) {
        const alias = canonicalizeComparisonText(norm(raw).toLowerCase());
        if (!alias || alias.length < 3) continue;
        if (!(chunk === alias || new RegExp(`(^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'i').test(chunk))) continue;
        const owners = ownerMap.get(alias) || new Set();
        const words = alias.split(/\s+/).filter(Boolean);
        const genericSingle = words.length === 1 && new Set(['odop','cfc','spv','msme','scheme','yojana','loan','subsidy','margin','money','credit','finance','business','plan','yuva','handloom','powerloom']).has(alias);
        if (owners.size > 1 || genericSingle) {
          for (const oid of owners) localAmbiguous.add(oid);
          continue;
        }
        local.push({ id:String(r.id||r.scheme_id), name:r.name||r.name_hi||String(r.id||r.scheme_id), type:'scheme', score:words.length*1000+alias.length, alias });
      }
    }
    local.sort((a,b)=>b.score-a.score);
    const best = local[0];
    if (best) {
      resolved.set(best.id, best);
      // A longer unique identity dominates shorter shared aliases inside the
      // same comparison segment (e.g. `CM-YUVA` dominates shared `YUVA`, and
      // `ODOP Margin Money` dominates shared `ODOP`/`Margin`/`Money`).
    } else if (localAmbiguous.size) {
      ambiguous.set(chunk, [...localAmbiguous]);
    }
  }
  // Also scan the full comparison text for distinct, uniquely-owned canonical
  // identities. This catches comma-separated target lists such as
  // `PMEGP, MYSY aur ODOP Margin Money`, while still ignoring shared aliases
  // such as `ODOP`, `YUVA`, `Handloom`, or `Powerloom`.
  for (const r of records) {
    if (!r || r._isService || r.record_type === 'Service') continue;
    const aliases = comparisonAliasValues(r);
    for (const raw of aliases) {
      const alias = norm(raw).toLowerCase();
      if (!alias || (ownerMap.get(alias)?.size || 0) !== 1) continue;
      const words = alias.split(/\s+/).filter(Boolean);
      const boundaryHit = qSearch === alias || qSearch.startsWith(alias + ' ') || qSearch.endsWith(' ' + alias) || qSearch.includes(' ' + alias + ' ');
      if (!boundaryHit) continue;
      const id=String(r.id||r.scheme_id);
      const item={id,name:r.name||r.name_hi||id,type:'scheme',score:words.length*1000+alias.length,alias};
      const prev=resolved.get(id); if (!prev || item.score>prev.score) resolved.set(id,item);
    }
  }

  const out=[...resolved.values()].sort((a,b)=>b.score-a.score);
  Object.defineProperty(out, 'ambiguities', { value: [...ambiguous.entries()], enumerable: false });
  return out;
}

function hasListCue(q){ const n=String(q||'').toLowerCase(); return /\b(?:list all|all schemes|show all|list of schemes|all plans|all available schemes|sabhi yojana|sabhi yojnaye|sabhi schemes|saari yojana|sari yojana)\b/i.test(n) || /(?:\u0938\u092d\u0940\s+\u092f\u094b\u091c\u0928\u093e\u090f\u0902|\u0938\u092d\u0940\s+\u092f\u094b\u091c\u0928\u093e\u0913\u0902|\u0938\u093e\u0930\u0940\s+\u092f\u094b\u091c\u0928\u093e\u090f\u0902|\u092f\u094b\u091c\u0928\u093e\u0913\u0902\s+\u0915\u0940\s+\u0938\u0942\u091a\u0940|\u0938\u0942\u091a\u0940)/i.test(n); }

function hasSpecificRecommendationContext(question, records = [], entities = {}) {
  // Concrete structured slots always count as recommendation context.
  if (entities.age != null && (entities.amount != null || entities.sector || entities.location || entities.business_stage || entities.objective)) return true;
  if (entities.sector || entities.location || entities.business_stage) return true;
  if (entities.amount != null && hasRecommendationCue(question)) return true;

  const q = norm(question);
  const romanQ = searchInternal?.romanizeSearchText ? searchInternal.romanizeSearchText(q) : q;
  const stop = new Set([
    ...GENERIC_ENTITY_TOKENS,
    'who','what','which','best','recommend','suggest','suitable','for','me','mere','liye','kaunsi','kaun','si','scheme','yojana','plans','plan',
    'kya','hai','hain','he','ho','batao','bataiye','please','the','a','an','is','are','my','i','want','wanting','new','naya','sabse','achha','achchi','achhi',
    'bank','banks','portal','documents','document','process','procedure','certificate','certification','apply','application','kaise','kahan','kaha','milega','milega',
    'sarkari','government','govt','help','madad','interest','rate','capital','working','information','info','details','chahiye','need','wanted','please','mereko','mujhe','main','mai','hoon','hun','hu','kya','koi','kuch','women','woman','mahila','sc','st','obc','special','general','rural','urban'
  ]);
  const rawTokens = romanQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
  const specificTokens = rawTokens.filter(t => t.length >= 3 && !stop.has(t));
  if (!specificTokens.length) return false;

  // Prefer structured metadata, not free-form descriptions, as evidence of a
  // real recommendation constraint. This prevents generic "business help"
  // from being treated as sufficient context while allowing occupations,
  // sectors, product families, etc. that are actually represented in JSON.
  const corpusTokens = new Set();
  for (const r of records.filter(r => !r?._isService)) {
    const x = r?._raw || r || {};
    const fields = [
      x.name, x.name_hi, x.short_name, x.keywords, x.synonyms,
      x.target_beneficiaries, x.applicant_type, x.sector, x.activities_covered,
      x.category, x.category_hi
    ].flatMap(arr).filter(Boolean);
    const text = fields.map(v => {
      const raw = norm(Array.isArray(v) ? v.join(' ') : v);
      return searchInternal?.romanizeSearchText ? searchInternal.romanizeSearchText(raw) : raw;
    }).join(' ');
    for (const token of text.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean)) corpusTokens.add(token);
  }
  return specificTokens.some(token => corpusTokens.has(token) || (searchInternal?.normalizedTokenSimilarity && token.length >= 4 && [...corpusTokens].some(ct => ct.length >= 4 && searchInternal.normalizedTokenSimilarity(token, ct) >= 0.78)));
}



function hasCanonicalEntityFocus(question, entry) {
  if (!entry) return false;
  const qn = norm(question);
  const raw = entry.raw || {};
  const canon = [raw.name, raw.name_hi, raw.short_name, raw.id, raw.scheme_code].filter(Boolean).map(norm);
  for (const c of canon) {
    if (!c || !qn.includes(c)) continue;
    if (c.split(/\s+/).filter(Boolean).length >= 2) return true;
    if (c === norm(raw.id) || /^[a-z0-9-]{3,20}$/i.test(String(raw.id || ''))) return true;
  }
  const alias = norm(entry.bestAlias || '');
  const generic = new Set(['loan','subsidy','grant','funding','finance','certificate','portal','documents','document','process','training','handloom','powerloom','yuva','margin money','obc','sc','st','women','woman','mahila','special','general']);
  if (alias && !generic.has(alias) && /^[a-z0-9-]{3,20}$/i.test(alias) && qn.includes(alias)) return true;
  return false;
}

function isGenericCategoryOnlyQuery(q, entities = {}) {
  const n = norm(q);
  const facet = /\b(?:obc|sc|st|women|woman|mahila|special|general|minority|transgender|pwd)\b|\u0913\u092c\u0940\u0938\u0940|\u090f\u0938\u0938\u0940|\u090f\u0938\u091f\u0940|\u092e\u0939\u093f\u0932\u093e/i.test(n);
  const benefit = /\b(?:benefit|benefits|extra|special benefit|subsidy|support|milega|milenge|milegi|faayda|fayda|advantage)\b|\u0932\u093e\u092d|\u092b\u093e\u092f\u0926|\u0938\u092c\u094d\u0938\u093f\u0921\u0940/i.test(n);
  return facet && benefit && !entities.scheme_name && !entities.entity_id;
}

function resolveTargetAfterDependencyPhrase(question, records = []) {
  const q = norm(question);
  // Generic grammatical focus: "X nahi/bina/without ... to Y" usually asks
  // about Y, while X is a prerequisite/dependency mention. Resolve Y from the
  // same JSON entity registry rather than privileging the earlier token.
  const m = q.match(/^(?:.*?)(?:\bnahi\b|\bwithout\b|\bbina\b|\bno\b)[^?]*?\b(?:to|then|phir)\b\s+(.+?)(?:[?!.]|$)/i);
  if (!m) return null;
  const tail = m[1].trim();
  if (!tail) return null;
  const index = buildIndex(records);
  const hits = index.map(entry => {
    const matches = aliasMatches(tail, entry);
    return matches.length ? {entry, score: matches[0].score} : null;
  }).filter(Boolean).sort((a,b)=>b.score-a.score);
  if (!hits.length) return null;
  const top=hits[0], second=hits[1];
  const tailNorm = norm(tail);
  const topRaw = top.entry?.raw || top.entry || {};
  const canonicalTailMatch = [
    topRaw.id, topRaw.scheme_id, topRaw.short_name, topRaw.name, topRaw.name_hi
  ].filter(Boolean).map(norm).some(v => v === tailNorm);
  if (canonicalTailMatch && (!second || top.score >= second.score)) return top.entry;
  if (top.score >= 15000 && (!second || top.score >= second.score * 1.35)) return top.entry;
  return null;
}

function isBroadLowInformationQuery(q){
  const broad = /\b(?:loan|credit|subsidy|grant|training|business|finance|funding|scheme|yojana|plan)\b|ऋण|लोन|क्रेडिट|सब्सिडी|अनुदान|प्रशिक्षण|व्यवसाय|वित्त|फंडिंग|योजना|स्कीम/i.test(q);
  const selection = /\b(?:which|what|kaunsi|kaun si|kaun sa|konsi|konsi|best|suitable|recommend|suggest|kaise|how)\b|कौन|कौन-सी|कौन सी|कौन सा|कौन-सा|कौनसी|सबसे अच्छी|उपयुक्त|बताइए|बताओ/i.test(q);
  return broad && selection;
}

function genericFamilyCandidates(question, records = []) {
  const q = norm(question);
  const genericTokens = new Set(['loan','loans','credit','subsidy','grant','funding','finance','certificate','certification','portal','documents','document','paper','papers','process','training','handloom','powerloom','yuva','margin money','scheme','yojana','plan','service']);
  const tokens = q.split(/\s+/).filter(Boolean);
  const matchedTokens = [];
  for (const token of genericTokens) {
    if (q === token || q.includes(token)) matchedTokens.push(token);
  }
  if (!matchedTokens.length) return [];
  const scored = records.map(r => {
    const fields = [r.name,r.name_hi,r.short_name,...arr(r.keywords),...arr(r.synonyms),...arr(r.colloquial_searches),...arr(r.hinglish_queries),...arr(r.typo_variants)].filter(Boolean).map(norm);
    let score = 0;
    for (const token of matchedTokens) {
      if (fields.some(f => f === token)) score += 100;
      else if (fields.some(f => f.includes(token))) score += 30;
    }
    return { raw:r, id:r.id || r.scheme_id, name:r.name || r.scheme_name || r.title, type:r._isService || r.record_type === 'Service' ? 'service' : 'scheme', score };
  }).filter(x => x.score > 0).sort((a,b)=>b.score-a.score);
  return scored.slice(0, 6);
}


// Universal ambiguity detector for user-facing scheme references. This is data-driven:
// it derives meaningful family tokens from canonical scheme identity fields instead of
// hard-coding ODOP/Mukhyamantri. Shared generic words (loan, scheme, policy, etc.) are
// excluded so broad financial wording still routes to recommendation/other intent logic.

function inferRequestProfile(question = '') {
  const q = norm(question);
  const profile = { intent: 'general', signals: new Set() };
  const amountMentioned = extractAmount(question).amount != null;
  const explicitLoan = /\b(?:loan|finance|credit|funding|business loan|paisa|paise|ऋण|लोन|वित्त|फंडिंग|पैसा|राशि)\b/i.test(q);
  const amountNeed = amountMentioned && /\b(?:chahiye|need|want|required|loan)\b|चाहिए|जरूरत/i.test(q);
  if (hasCompareCue(q)) profile.intent = 'comparison';
  else if (explicitLoan || amountNeed) profile.intent = 'loan';
  else if (hasEligibilityCue(q) && !amountNeed) profile.intent = 'eligibility';
  else if (hasDirectCalculationCue(q)) profile.intent = 'calculation';
  else if (/\b(?:portal|website|url|site)\b|पोर्टल|वेबसाइट/i.test(q)) profile.intent = 'portal';
  else if (/\b(?:process|apply|application|documents?|papers?|proof)\b|प्रक्रिया|आवेदन|दस्तावेज|कागजात|प्रमाणपत्र/i.test(q)) profile.intent = 'process';
  if (explicitLoan || amountNeed) profile.signals.add('loan');
  if (/\b(?:subsidy|grant|assistance|benefit|benefits|fayda|fayde|margin money|incentive)\b|सब्सिडी|अनुदान|सहायता|लाभ|फायदा|मार्जिन मनी|प्रोत्साहन/i.test(q)) profile.signals.add('subsidy');
  if (/\b(?:handloom|powerloom|loom|weaver|bunkar)\b|हथकरघा|पॉवरलूम|करघा|बुनकर/i.test(q)) profile.signals.add('handloom');
  if (/\b(?:solar|saur|saur urja|renewable)\b|सौर|सौर ऊर्जा/i.test(q)) profile.signals.add('solar');
  if (/\b(?:training|skill|toolkit|trainer)\b|प्रशिक्षण|कौशल|टूलकिट/i.test(q)) profile.signals.add('training');
  if (/\b(?:award|puraskar|prize)\b|पुरस्कार|अवार्ड/i.test(q)) profile.signals.add('award');
  if (/\b(?:export|exporter|air freight|port|cargo|trade)\b|निर्यात/i.test(q)) profile.signals.add('export');
  if (/\b(?:marketing|market|mda|promotion|fair|exhibition)\b|मार्केटिंग|बाजार|प्रदर्शनी|मेला/i.test(q)) profile.signals.add('marketing');
  return profile;
}

function candidateIntentScore(record, profile) {
  const r = record || {};
  const corpus = [r.name, r.name_hi, r.short_name, r.category, r.category_hi, r.description, r.description_hi,
    ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
    ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])].filter(Boolean).join(' ').toLowerCase();
  let score = 0;
  const has = x => corpus.includes(x);
  if (profile.intent === 'loan') {
    if (r.calculation) score += 10;
    if (r.loan_amount || r.funding_amount || r.max_limit) score += 8;
    if (/credit|loan|finance|funding|ऋण|लोन|वित्त|क्रेडिट/.test(corpus)) score += 12;
    if (/credit assistance|credit|finance|financial|loan/.test(String(r.category || '').toLowerCase() + ' ' + String(r.description || '').toLowerCase())) score += 12;
    if (r.max_limit_value != null) score += 4;
  }
  if (profile.signals.has('subsidy')) {
    if (r.calculation) score += 8;
    if (/subsidy|grant|assistance|margin money|incentive|सब्सिडी|अनुदान|सहायता|मार्जिन|प्रोत्साहन/.test(corpus)) score += 15;
  }
  if (profile.signals.has('handloom') && has('handloom')) score += 18;
  if (profile.signals.has('powerloom') && has('powerloom')) score += 18;
  if (profile.signals.has('solar') && /solar|saur urja|सौर/.test(corpus)) score += 20;
  if (profile.signals.has('training') && /training|skill|toolkit|प्रशिक्षण|कौशल|टूलकिट/.test(corpus)) score += 18;
  if (profile.signals.has('award') && /award|puraskar|prize|पुरस्कार|अवार्ड/.test(corpus)) score += 18;
  if (profile.signals.has('export') && /export|exporter|air freight|port|cargo|trade|निर्यात/.test(corpus)) score += 18;
  if (profile.signals.has('marketing') && /marketing|market|mda|promotion|fair|exhibition|मार्केटिंग|बाजार|प्रदर्शनी|मेला/.test(corpus)) score += 18;
  if (profile.intent === 'eligibility' && r.eligibility) score += 5;
  if (profile.intent === 'process' && r.application_process) score += 6;
  if (profile.intent === 'portal' && (r.official_portal || r.application_portal || r.go_link)) score += 5;
  if (profile.intent === 'calculation' && r.calculation) score += 12;
  return score;
}

function rankAmbiguityCandidates(question, candidates = []) {
  if (!Array.isArray(candidates) || candidates.length < 2) return candidates;
  const profile = inferRequestProfile(question);
  const ranked = candidates.map((record, index) => ({ record, index, intentScore: candidateIntentScore(record, profile) }));
  ranked.sort((a,b) => (b.intentScore - a.intentScore) || (a.index - b.index));
  return ranked.map(x => x.record);
}

function universalAmbiguityCandidates(question, records = []) {
  const canonicalQ = normalizeFamilyVariants(String(question || '').normalize('NFKC').toLowerCase());
  const q = canonicalQ.replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ').replace(/\s+/g, ' ').trim();
  if (!q) return null;

  const identityStop = new Set([
    'scheme','schemes','yojana','yojnaye','yojnayen','policy','policies','programme','program','development','vikas',
    'assistance','support','facility','facilities','centre','center','common','micro','small','state','uttar','pradesh',
    'government','credit','loan','loans','subsidy','grant','funding','finance','business','plan','project','cost',
    'amount','benefit','benefits','process','portal','website','application','apply','documents','document','eligibility',
    'eligible','qualification','interest','rate','money','margin','contribution','share','percentage','help',
    'kaise','kaise','kya','hai','he','me','mein','ka','ki','ke','par','liye','mujhe','mere','mera','meri','chahiye',
    'batao','bataiye','kitna','kitni','kitne','paisa','paise','mil','milega','milegi','fayda','fayde','detail','details',
    'aur','or','and','vs','v','versus','compare','comparison','difference','fark','antar','tulana','better','which','what',
    'how','can','take','get','for','with','from','under','into','this','that','one','some','need','want','please'
  ]);
  const shortNoise = new Set(['odop','msme','cfc','spv','up','pm','cm','mda','vssy']);
  const normalizeIdentity = (value) => canonicalizeComparisonText(String(value || '').toLowerCase())
    .replace(/\bpradhan\s+mantri\b/gi, 'pradhanmantri')
    .replace(/\bmukhya\s+mantri\b/gi, 'mukhyamantri')
    .replace(/मुख्य\s*मंत्री/g, 'मुख्यमंत्री')
    .replace(/[_-]+/g, ' ')
    .replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ')
    .replace(/\s+/g, ' ').trim();

  // Identity corpus is intentionally limited to canonical identity-ish fields,
  // not descriptions, benefits or process text; this prevents words like "loan"
  // and "benefit" from generating fake ambiguity groups.
  const rows = records.filter(r => r && r.service_subtype !== 'concept_definition').map(r => {
    const ids = [r.name, r.name_hi, r.short_name, r.id, r.scheme_id].filter(Boolean).map(normalizeFamilyVariants).map(normalizeIdentity);
    const tokens = new Set(ids.flatMap(x => x.split(/\s+/).filter(Boolean)));
    // Add canonical family tokens when a record contains the known orthographic family.
    const joined = ids.join(' ');
    if (/\bmukhyamantri\b/i.test(joined) || /मुख्यमंत्री/.test(joined)) tokens.add('mukhyamantri');
    if (/\bpradhanmantri\b/i.test(joined) || /प्रधान\s*मंत्री/.test(joined)) tokens.add('pradhanmantri');
    return { record:r, tokens };
  });

  const ownerMap = new Map();
  for (const row of rows) {
    for (const token of row.tokens) {
      if (token.length < 3 || identityStop.has(token)) continue;
      if (/^\d+$/.test(token)) continue;
      const set = ownerMap.get(token) || new Set();
      set.add(String(row.record.id || row.record.scheme_id));
      ownerMap.set(token, set);
    }
  }

  const candidateGroups = [];
  for (const [token, ids] of ownerMap.entries()) {
    if (ids.size < 2) continue;
    const tokenMatches = new RegExp(`(^|\\s)${token.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\$&')}(?=\\s|$)`, 'i').test(q);
    if (!tokenMatches) continue;
    const candidateRecords = rows.filter(x => ids.has(String(x.record.id || x.record.scheme_id))).map(x => x.record);
    if (candidateRecords.length < 2) continue;
    const nonNoise = token.length >= 4 || shortNoise.has(token);
    if (!nonNoise) continue;
    candidateGroups.push({ token, candidates:candidateRecords.slice(0, 6) });
  }

  if (!candidateGroups.length) return null;

  // Prefer the strongest/most specific family token. A very broad token such as
  // "export" may have many owners; that is still valid ambiguity, but a longer token
  // such as "mukhyamantri" or "handloom" is a better user-facing label.
  candidateGroups.sort((a,b) => (b.token.length - a.token.length) || (a.candidates.length - b.candidates.length));
  const primary = candidateGroups[0];
  const unique = [...new Map(primary.candidates.map(r => [String(r.id || r.scheme_id), r])).values()];

  // Intent-aware narrowing for family ambiguity. A family word such as
  // `mukhyamantri` may belong to several policy areas, but a query that
  // explicitly asks for a loan/credit amount should not show unrelated
  // pension, award, or utility schemes merely because their canonical name
  // also contains the family phrase. This remains registry-driven: relevance
  // is inferred from the request profile and each record's own canonical
  // category/calculation/financial metadata.
  const profile = inferRequestProfile(question);
  let relevant = unique;
  if (profile.intent === 'loan' || profile.signals.has('loan')) {
    const financial = unique.filter(record => {
      if (!record || record._isService || record.record_type === 'Service') return false;
      const corpus = [
        record.category, record.category_hi, record.description, record.description_hi,
        record.name, record.name_hi, record.short_name,
        ...(Array.isArray(record.keywords) ? record.keywords : []),
        ...(Array.isArray(record.synonyms) ? record.synonyms : [])
      ].filter(Boolean).join(' ').toLowerCase();
      // For an explicit financing request, prefer records that the registry
      // classifies as credit assistance. Merely mentioning a numeric ceiling
      // or the word `loan` somewhere in a descriptive field is not enough to
      // make a non-finance policy a candidate.
      return String(record.category || '').toLowerCase().includes('credit assistance')
        || String(record.category || '').toLowerCase().includes('credit')
        || String(record.category || '').toLowerCase().includes('financial assistance');
    });
    if (financial.length >= 2) relevant = financial;
  }

  const ranked = rankAmbiguityCandidates(question, relevant);
  return ranked.length > 1 ? { token: primary.token, candidates: ranked.slice(0,6), recommendedId: String(ranked[0].id || ranked[0].scheme_id) } : null;
}

function resolveSpecificFuzzyCandidate(question, records = [], current = {}) {
  if (!searchInternal?.normalizedTokenSimilarity) return current;
  const stop = new Set(['me','mein','in','on','for','the','a','an','and','aur','mereko','mujhe','ke','ki','ka','par','liye','batao','bataiye','kitna','kitni','kitne','how','what','is','kya','hai','he','project','calculation','calculate','subsidy','loan','paisa','paise','amount','funding','grant','assistance','scheme','yojana','plan','service','business']);
  const qTokens = norm(question).split(/\s+/).filter(Boolean).filter(t => !stop.has(t));
  if (!qTokens.length) return current;
  const scored = records.map(r => {
    const fields = [r.name,r.name_hi,r.short_name,...arr(r.keywords),...arr(r.colloquial_searches),...arr(r.hinglish_queries),...arr(r.typo_variants)].filter(Boolean).map(norm);
    const corpus = fields.flatMap(f => f.split(/\s+/).filter(Boolean));
    let matched=0;
    for (const qt of qTokens) {
      if (corpus.some(ct => ct === qt || (qt.length >= 4 && ct.length >= 4 && searchInternal.normalizedTokenSimilarity(qt,ct) >= 0.72))) matched++;
    }
    return {r, matched, coverage: matched/qTokens.length};
  }).filter(x=>x.coverage >= 0.66).sort((a,b)=>b.coverage-a.coverage);
  if (!scored.length) return current;
  const top = scored[0]; const second = scored[1];
  if (top.coverage === 1 && (!second || second.coverage < top.coverage)) {
    const r = top.r;
    return {best:{raw:r,id:r.id||r.scheme_id,name:r.name||r.scheme_name||r.title,type:r._isService||r.record_type==='Service'?'service':'scheme',aliases:[]}, candidates:[{raw:r,id:r.id||r.scheme_id,name:r.name||r.scheme_name||r.title,type:r._isService||r.record_type==='Service'?'service':'scheme'}], ambiguous:false};
  }
  return current;
}


function buildUrlIdentityResolutionQuestion(question, records = []) {
  const original = String(question || '').normalize('NFKC');

  const urlRe = /https?:\/\/[^\s<>()]+/gi;
  if (!urlRe.test(original)) return original;

  const stripped = original
    .replace(urlRe, ' ')
    .replace(/[()[\]{}.,:;!?]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return '';

  const canonicalMentioned = records.some(r => {
    const values = [
      r?.id,
      r?.name,
      r?.name_hi,
      r?.short_name
    ]
      .filter(Boolean)
      .map(v => String(v).normalize('NFKC').toLowerCase().trim());

    return values.some(v => v.length >= 3 && stripped.toLowerCase().includes(v));
  });

  return canonicalMentioned ? original : stripped;
}

function detectMsmeClassificationQuestion(question, records = []) {
  const q = norm(question);
  const hasMsme = /\b(?:msme|micro|small|medium|enterprise|udyam|msme\s+category|msme\s+classification)\b|एमएसएमई|सूक्ष्म|लघु|मध्यम|उद्यम|श्रेणी|वर्गीकरण/i.test(q);
  const hasTurnover = /\b(?:turnover|sales|revenue)\b/i.test(q) || /टर्नओवर|कारोबार|बिक्री|राजस्व/i.test(q);
  const hasInvestment = /\b(?:investment|invested|plant\s*(?:and|&)\s*machinery)\b/i.test(q) || /निवेश|मशीनरी/i.test(q);
  const asksCategory = /\b(?:category|classification|class|which\s+category|what\s+category|kis\s+(?:category|shreni)|kaunsi\s+category|kaun\s+si\s+category|category\s+me)\b/i.test(q) || /श्रेणी|वर्ग|वर्गीकरण|किस\s+श्रेणी|किस\s+श्रेणी\s+में|कौन\s+सी\s+श्रेणी|कौन\s+सी\s+श्रेणी\s+में|किस\s+वर्ग/i.test(q);
  const hasNumericAmount = /(?:₹|rs\.?|inr)?\s*\d+(?:[.,]\d+)?\s*(?:crore|cr|करोड़|lakh|lac|लाख)?/i.test(q);
  // If the user explicitly named another canonical scheme/service, that identity
  // must own the turn. This prevents inputs such as `Textile Policy ... 8 lakh
  // investment` or `PMEGP ... 20 lakh` from being hijacked by the MSME utility.
  const canonicalNonMsmeIdentity = (Array.isArray(records) ? records : []).some(r => {
    const id = String(r?.id || r?.scheme_id || '').toLowerCase();
    const identityValues = [r?.name, r?.name_hi, r?.short_name, ...(Array.isArray(r?.aliases) ? r.aliases : [])]
      .filter(Boolean).map(v => norm(v)).filter(v => v.length >= 4);
    if (!identityValues.length) return false;
    if (id === 'msme-classification-001' || /msme|udyam/.test(id)) return false;
    return identityValues.some(v => v.split(/\s+/).length >= 2 && q.includes(v));
  });
  if (canonicalNonMsmeIdentity) return false;

  // A standalone numeric turnover/investment statement is enough to enter the
  // MSME classification utility. The service then asks for the missing criterion.
  return ((hasTurnover || hasInvestment) && hasNumericAmount)
      || (hasMsme && (hasTurnover || hasInvestment) && asksCategory);
}

function extractMsmeClassificationAmounts(question) {
  const q = norm(question).replace(/,/g, '');
  const out = { turnover: null, investment: null };
  const rx = /(turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व|investment|invested|निवेश)\s*(?:is|of|=|:)?\s*(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crore|cr|करोड़|lakh|lac|लाख)?/gi;
  for (const m of q.matchAll(rx)) {
    const n = Number(m[2]); if (!Number.isFinite(n)) continue;
    const u = String(m[3] || '').toLowerCase();
    const rupees = /lakh|lac|लाख/i.test(u) ? n * 1e5 : n * 1e7;
    const normalized = rupees / 1e7;
    const label = m[1].toLowerCase();
    if (/turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व/i.test(label)) out.turnover = normalized;
    else out.investment = normalized;
  }
  // Hindi/Hinglish/number-first forms: “100 crore turnover”, “20 करोड़ निवेश”
  const rx2 = /(₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crore|cr|करोड़|lakh|lac|लाख)\s*(turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व|investment|invested|निवेश)/gi;
  for (const m of q.matchAll(rx2)) {
    const n = Number(m[2]); if (!Number.isFinite(n)) continue;
    const u = String(m[3] || '').toLowerCase();
    const crore = /crore|cr|करोड़/i.test(u);
    const normalized = crore ? n : n / 100;
    const label = m[4].toLowerCase();
    if (/turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व/i.test(label)) out.turnover = normalized;
    else out.investment = normalized;
  }
  return out;
}

function parseQuery(question, records = [], aliases = {}, context = {}) {
  const q = norm(question);
  // MSME classification is a distinct factual/calculation intent. Resolve it
  // before generic Udyam/MSME entity search so “100 crore turnover” cannot be
  // hijacked by the Udyam Registration service.
  const msmeClassification = detectMsmeClassificationQuestion(question, records);
  if (msmeClassification) {
    const amounts = extractMsmeClassificationAmounts(question);
    return {
      query: question, originalQuestion: question, intent: 'MSME_CLASSIFICATION', confidence: 0.99,
      entities: {
        turnover_crore: amounts.turnover, investment_crore: amounts.investment,
        amount: amounts.turnover != null ? amounts.turnover * 100 : (amounts.investment != null ? amounts.investment * 100 : null),
        amount_unit: 'lakh', amountKind: amounts.turnover != null ? 'turnover' : 'investment',
        msme_classification: true, entity_id: 'MSME-CLASSIFICATION-001', scheme_name: 'MSME Classification', record_type: 'service'
      },
      mode: 'msme_classification', source: 'deterministic'
    };
  }
  // District-directory queries are routed through the directory service record
  // even when the user asks only a short fragment such as "DIC kaha hai".
  // The actual district office facts are read later from services.json.
  const directoryService = records.find(r => (r.record_type === 'Service' || r._isService) && r.service_subtype === 'district_directory');
  const dicWords = ['dic','district industries centre','district industries center','jila udyog kendra','district industries office','dic office'];
  const isDicQuery = Boolean(directoryService && dicWords.some(w => q.includes(w)) && /\b(?:kaha|kahan|where|office|address|location|contact|phone|email|dic)\b|कहाँ|कहा|पता|दफ्तर|कार्यालय|फोन|ईमेल/i.test(q));
  const definitionTurn = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab|what\s+does)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(q);

  // F9 routing guard: when the current question explicitly names a canonical
  // non-concept SERVICE (including a multi-word service name), that service must
  // outrank a duplicate service_subtype=concept_definition record. This keeps
  // factual/detail questions such as “Udyam Assist Platform kya hai?” anchored
  // to the real FORM-003 service record instead of CONCEPT-008.
  const explicitCanonicalService = records
    .filter(r => (r?.record_type === 'Service' || r?._isService) && r?.service_subtype !== 'concept_definition')
    .map(r => {
      // This early service gate is an identity lock, so only canonical identity
      // fields may establish ownership. Supporting keywords/colloquial questions
      // are intentionally excluded; e.g. Udyam Registration contains TReDS as a
      // related keyword/question, but that does not make Udyam the TReDS concept.
      const aliases = [r.id, r.name, r.name_hi, r.short_name]
        .filter(Boolean).map(norm).filter(Boolean);
      const matched = aliases
        .filter(a => a.length >= 4 && q.includes(a))
        .sort((a, b) => b.length - a.length)[0] || null;
      return matched ? { r, matched } : null;
    })
    .filter(Boolean)
    .sort((a, b) => b.matched.length - a.matched.length)[0]?.r || null;

  // Concept-definition records are factual sources only when the user is actually
  // asking for a definition, unless an explicit canonical service identity is
  // present in the same question. A bare term like “margin money” must remain
  // eligible for scheme ambiguity instead of being hijacked by its definition record.
  const resolutionRecords = explicitCanonicalService
    ? records.filter(r => r?.service_subtype !== 'concept_definition')
    : (definitionTurn ? records : records.filter(r => r?.service_subtype !== 'concept_definition'));
  const identityResolutionQuestion = buildUrlIdentityResolutionQuestion(question, resolutionRecords);
  let { best, candidates, ambiguous } = resolveEntity(identityResolutionQuestion, resolutionRecords);
  let universalAmbiguityLocked = false;
  let universalAmbiguityRecommendedId = null;

  // Universal family ambiguity gate: when the user's wording names a shared identity
  // family (e.g. ODOP, Mukhyamantri, Handloom, Export, Award) without naming one
  // canonical record, do not guess. Keep exact multi-word identities authoritative.
  const universalAmbiguity = universalAmbiguityCandidates(identityResolutionQuestion, resolutionRecords);

  // Strong exact-identity lock: universal family ambiguity must never override
  // an actually named, uniquely owned scheme identity such as `CM-YUVA`, `MYSY`,
  // `PMEGP`, etc. This is intentionally generic: canonical names/IDs and unique
  // typo/alias variants are considered only when they belong to one record.
  const exactUniqueIdentity = (() => {
    const qn = norm(identityResolutionQuestion);
    const entries = [];
    for (const r of resolutionRecords) {
      const id = String(r.id || r.scheme_id || '').trim();
      const values = [r.id, r.name, r.name_hi, r.short_name, ...arr(r.aliases), ...arr(r.typo_variants)]
        .filter(Boolean).map(v => norm(v)).filter(v => v.length >= 4);
      for (const alias of values) entries.push({ r, alias });
    }
    const ownerMap = new Map();
    for (const e of entries) {
      const id = String(e.r.id || e.r.scheme_id || '');
      if (!ownerMap.has(e.alias)) ownerMap.set(e.alias, new Set());
      ownerMap.get(e.alias).add(id);
    }
    const hits = entries.filter(e => {
      if ((ownerMap.get(e.alias)?.size || 0) !== 1) return false;
      const a = e.alias;
      return qn === a || qn.startsWith(a + ' ') || qn.startsWith(a + ' me') ||
        qn.startsWith(a + ' mein') || qn.startsWith(a + ' mein ') || qn.startsWith(a + ' में');
    }).sort((a,b) => b.alias.length - a.alias.length);
    if (!hits.length) return null;
    const h = hits[0];
    return { raw:h.r, id:h.r.id || h.r.scheme_id, name:h.r.name || h.r.scheme_name || h.r.title,
      type:h.r._isService || h.r.record_type === 'Service' ? 'service' : 'scheme', aliases:[h.alias], score:1000000, bestAlias:h.alias };
  })();

  if (exactUniqueIdentity) {
    best = exactUniqueIdentity;
    candidates = [exactUniqueIdentity];
    ambiguous = false;
  }

  const hasExactCanonicalIdentity = Boolean(best && best.bestAlias && (() => {
    const alias = norm(best.bestAlias);
    return alias.split(/\s+/).filter(Boolean).length >= 2 && identityResolutionQuestion.toLowerCase().includes(alias.toLowerCase());
  })());
  if (universalAmbiguity && !exactUniqueIdentity && !hasExactCanonicalIdentity) {
    best = null;
    ambiguous = true;
    universalAmbiguityLocked = true;
    universalAmbiguityRecommendedId = universalAmbiguity.recommendedId || null;
    candidates = universalAmbiguity.candidates.map(r => ({ raw:r, id:r.id || r.scheme_id, name:r.name || r.scheme_name || r.title, type:r._isService || r.record_type === 'Service' ? 'service' : 'scheme', aliases:[] }));
  }

    if ((!best || ambiguous) && !universalAmbiguityLocked) {
    const refined = resolveSpecificFuzzyCandidate(identityResolutionQuestion, resolutionRecords, { best, candidates, ambiguous });
    if (refined?.best) ({ best, candidates, ambiguous } = refined);
  }

  // Generic sector/family wording is intentionally ambiguous when multiple
  // canonical records in the two JSON datasets cover that family. Never pick
  // one policy merely because it contains the common word "handloom" or
  // "powerloom". A fully named/identity-bearing record still wins.
  const familyMatch = q.match(/\b(handloom|powerloom)\b/i);
  if (!universalAmbiguityLocked && familyMatch && !/\b(?:prime minister|mukhyamantri|cm[- ]?yuva|mysy|pmegp|mudra|odop|textile|garment|jhalkari|bunkar|saur)\b/i.test(q)) {
    const family = familyMatch[1].toLowerCase();
    const owners = resolutionRecords.filter(r => {
      const corpus = [r.id,r.name,r.name_hi,r.short_name,r.description,r.purpose,r.category,r.sector,
        ...arr(r.keywords),...arr(r.synonyms),...arr(r.colloquial_searches),...arr(r.hinglish_queries),...arr(r.typo_variants),
        ...arr(r.common_questions),...arr(r.related_questions)].filter(Boolean).join(' ').toLowerCase();
      return corpus.includes(family);
    });
    const uniqueOwners=[...new Map(owners.map(r=>[String(r.id||r.scheme_id),r])).values()];
    if (uniqueOwners.length > 1) {
      best=null; ambiguous=true;
      candidates=uniqueOwners.slice(0,6).map(r=>({raw:r,id:r.id||r.scheme_id,name:r.name||r.scheme_name||r.title,type:r._isService||r.record_type==='Service'?'service':'scheme',aliases:[]}));
    }
  }

  // Post-resolution semantic evidence pass. Exact/multi-word aliases remain authoritative;
  // otherwise a unique combination of salient structured tokens may override a
  // generic shared-keyword match, while equal evidence remains ambiguous.
  const protectedExplicitAlias = Boolean(best && best.bestAlias && (() => {
    const alias = norm(best.bestAlias);
    const words = alias.split(/\s+/).filter(Boolean);
    const nonGeneric = words.filter(w => !GENERIC_ENTITY_TOKENS.has(w));
    return words.length >= 2 && nonGeneric.length >= 1 && q.includes(alias);
  })());
  if (!universalAmbiguityLocked && !(best && best.score >= 900000) && !protectedExplicitAlias) {
    const evidence = salientTokenEvidence(identityResolutionQuestion, resolutionRecords);
    if (evidence) ({ best, candidates, ambiguous } = evidence);
  }

  // Recommendation context should not be hijacked by a weak keyword-derived
  // entity. For example, "manufacturing business + 20 lakh budget" may share
  // generic keywords with MYSY; without an explicit scheme mention, leave the
  // entity open so recommendation can rank across the dataset.
  const recommendationLikeQuery = hasRecommendationCue(q) || (extractAge(question) != null && /\b(?:business|manufacturing|service|budget|investment|start|starting)\b/i.test(q));
  if (best && !ambiguous && recommendationLikeQuery && !hasStrongEntityMention(question, best)) {
    candidates = candidates.length ? candidates : [best];
    best = null;
  }

  const followUpCue = /\b(?:isme|ismein|iske|iske liye|usme|uske|it|this|that|therein|mein|iska|is ka)\b|इसमें|इसमे|इसके|इसके लिए|उसमें|उसके|इसका|इसका process|इसकी/i.test(q);
  // A pending clarification is conversation state, not a business fact. Resolve
  // numeric/name selections generically before entity search can fall back to an
  // unrelated record.
  const pending = context?.pendingClarification;
  if (pending && Array.isArray(pending.candidates) && pending.candidates.length) {
    const rawAnswer = String(question ?? '').trim();
    const numberMatch = rawAnswer.match(/^(?:option\s*)?(\d{1,2})[.)]?$/i);
    let chosen = null;
    if (numberMatch) {
      const n = Number(numberMatch[1]);
      if (n >= 1 && n <= pending.candidates.length) chosen = pending.candidates[n - 1];
    }
    if (!chosen) {
      const nq = norm(rawAnswer);
      chosen = pending.candidates.find(c => {
        const vals = [c.id, c.name, c.short_name, ...(c.aliases || [])].filter(Boolean).map(norm);
        return vals.some(v => v === nq || (v.length >= 4 && nq.includes(v)));
      });
    }
    if (chosen) {
      best = { raw: chosen.raw || chosen, id: chosen.id, name: chosen.name, type: chosen.type, aliases: [] };
      candidates = [best];
      ambiguous = false;
    }
  }
  if (followUpCue && context?.activeEntity?.id) {
    const active = records.find(r => String(r.id || r.scheme_id) === String(context.activeEntity.id));
    const bestIsWeakGeneric = best && best.score < 20000;
    if (active && (!best || bestIsWeakGeneric)) {
      best = { raw: active, id: active.id || active.scheme_id, name: active.name || active.scheme_name || active.title, type: active.record_type === 'Service' || active._isService ? 'service' : 'scheme', aliases: [] };
      candidates = [best, ...(candidates || []).filter(x => String(x.id) !== String(best.id))];
      ambiguous = false;
    }
  }
  // Generic nouns/families are never allowed to fall through to an arbitrary
  // single search result. Build candidates from current JSON metadata instead.
  let genericCandidates = !best && !ambiguous ? genericFamilyCandidates(question, resolutionRecords) : [];
  // Generic loan-document questions should stay within financial schemes. A
  // service such as Udyam Assist must never win merely because it happens to
  // contain the word `documents` in its metadata. The answer is still derived
  // entirely from the two canonical JSON datasets.
  const genericLoanDocuments = /\b(?:loan|loans|credit|finance|funding|lending|ऋण|लोन|कर्ज|वित्त)\b/i.test(q)
      && /\b(?:documents?|papers?|proof|kagaz|कागज|कागजात|दस्तावेज)\b/i.test(q);
  if (genericLoanDocuments) {
    const financial = resolutionRecords.filter(r => {
      if (r?._isService || r?.record_type === 'Service') return false;
      const corpus = JSON.stringify(r).toLowerCase();
      return r?.category === 'Credit Assistance & Facilitation'
        || /\b(?:loan|loans|credit|funding|finance|lending|subsidy)\b/i.test(corpus);
    });
    genericCandidates = genericFamilyCandidates(q, financial);
  }
  const genericOnlyQuery = genericCandidates.length > 1 || /^(?:loan|loans|credit|subsidy|grant|funding|finance|certificate|certification|portal|documents?|papers?|process|training|handloom|powerloom|yuva|cfc|spv|odop|msme|margin\s+money|scheme|yojana|plan|service)$/i.test(q);
  if (!best && !ambiguous && genericOnlyQuery) {
    candidates = genericCandidates.length ? genericCandidates : candidates;
    ambiguous = candidates.length > 1;
  }

  const dependencyTarget = resolveTargetAfterDependencyPhrase(question, resolutionRecords);
  if (dependencyTarget) {
    best = dependencyTarget;
    ambiguous = false;
  }

  // Final specificity gate: if the current query, after removing grammatical
  // glue words, exactly matches one multi-word JSON alias, that unique alias
  // outranks broader family candidates. This is generic evidence ranking and
  // deliberately avoids any scheme-name-specific exception.
  const qCompactFinal = compactSemantic(question);
  if (qCompactFinal) {
    const exactPhraseOwners = resolutionRecords.map(r => {
      const aliases = [r.id, r.name, r.name_hi, r.short_name, ...arr(r.keywords), ...arr(r.synonyms), ...arr(r.colloquial_searches), ...arr(r.hinglish_queries), ...arr(r.typo_variants)].filter(Boolean).map(norm);
      const hit = aliases.find(a => a.split(/\s+/).length >= 2 && !isLowInformationAlias(a) && compactSemantic(a) === qCompactFinal);
      return hit ? { r, hit } : null;
    }).filter(Boolean);
    if (exactPhraseOwners.length === 1) {
      const r = exactPhraseOwners[0].r;
      best = { raw:r, id:r.id || r.scheme_id, name:r.name || r.scheme_name || r.title, type:r._isService || r.record_type === 'Service' ? 'service' : 'scheme', aliases:[exactPhraseOwners[0].hit], score:1000000 };
      candidates = [best];
      ambiguous = false;
    }
  }

  // Final shared-token guard: no later semantic/fuzzy pass may collapse an
  // exact shared acronym into one arbitrary record.
  const exactSharedFinal = new Set(['cfc','spv','odop','msme']);
  if (exactSharedFinal.has(q)) {
    const sharedOwners = buildIndex(resolutionRecords).filter(entry => entry.aliases.some(a => norm(a) === q));
    const uniqueSharedOwners = [...new Map(sharedOwners.map(e => [e.id, e])).values()];
    if (uniqueSharedOwners.length > 1) {
      best = null;
      candidates = uniqueSharedOwners;
      ambiguous = true;
    }
  }

  const entities = {};
  if (isDicQuery && directoryService) {
    entities.is_dic_query = true;
    entities.entity_id = directoryService.id;
    entities.scheme_name = directoryService.name;
    entities.record_type = 'service';
    best = { raw: directoryService, id: directoryService.id, name: directoryService.name, type: 'service', aliases: [] };
    candidates = [best];
    ambiguous = false;
  }

  if (best && !entities.is_dic_query) {
    entities.scheme_name = best.name;
    entities.entity_id = best.id;
    entities.record_type = best.type;
  }
  if (candidates?.length) {
    entities.scheme_candidates = candidates.map(x=>x.name).filter(Boolean).slice(0,6);
    entities.candidates = candidates.slice(0,6).map(x => ({
      id: x.id, name: x.name, type: x.type, raw: x.raw
    }));
  }
  if (universalAmbiguityRecommendedId) entities.ambiguous_recommended_id = universalAmbiguityRecommendedId;
  if (ambiguous) {
    entities.ambiguous_candidates = candidates.map(x=>x.name).filter(Boolean).slice(0,6);
    entities.ambiguous_candidate_records = candidates.slice(0,6).map(x => ({
      id: x.id, name: x.name, type: x.type, raw: x.raw
    }));
  }

  const age = extractAge(question);
  if (age != null) { entities.age = age; entities.explicit_age = age; }
  const amt = extractAmount(question);
  // Amount extraction is already unit-aware and validated. Do not gate it on
  // a second regex containing mojibake/encoding variants; that gate previously
  // dropped valid Hindi amounts such as "20 लाख" before the calculator saw them.
  if (amt.amount != null) {
    entities.amount = Number(amt.amount);
    entities.amount_unit = amt.amount_unit || 'lakh';
  }

  const nameMatch = q.match(/(?:my name is|mera naam)\s+([^,.;!?]+?)(?:\s+(?:hai|he)|$)/i)
    || q.match(/मेरा\s+नाम\s+([^,.;!?]+?)\s+है$/iu);
  if (nameMatch) entities.user_name_to_set = nameMatch[1].trim();

  const districtCandidate = extractDistrict(question);
  if (districtCandidate) entities.user_district_to_set = districtCandidate;

  const category = detectCategory(q);
  if (category) entities.user_category = category;
  if (!best && isGenericCategoryOnlyQuery(q, {})) {
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
    delete entities.scheme_candidates;
    delete entities.candidates;
    delete entities.ambiguous_candidates;
    delete entities.ambiguous_candidate_records;
    ambiguous = false;
  }
  if (/food\s*processing|food\s*manufactur|processing\s+unit|food\s+unit|manufactur|विनिर्माण|उत्पादन/i.test(q)) entities.sector = 'manufacturing';
  else if (/\b(?:textile|textiles|garment|garments|handloom|powerloom|silk|weaving|loom|fabric)\b|वस्त्र|टेक्सटाइल|कपड़ा|परिधान|हथकरघा|हैंडलूम|पावरलूम|रेशम|बुनाई|करघा/i.test(q)) entities.sector = 'textile';
  else if (/\bservice\b|सेवा/i.test(q)) entities.sector = 'service';

  const profileQuestionCue = /\b(?:benefit|benefits|fayda|fayde|advantage|subsidy|loan|interest|scheme|yojana|recommend|best|which|what|kya|kaise|portal|documents?|process)\b|लाभ|फायदा|सब्सिडी|लोन|ब्याज|योजना|क्या|कैसे|पोर्टल|दस्तावेज|प्रक्रिया/i.test(q);
  const explicitProfileUpdate = Boolean(
    !profileQuestionCue && (
      entities.user_name_to_set || entities.user_district_to_set || entities.explicit_age != null ||
      (entities.user_category && /(?:mera|main|i am|i'm|im|मैं|हम)\b/i.test(q))
    )
  );

  // Reuse already-saved profile facts for recommendation/selection queries,
  // but never let saved context alter a direct scheme information query.
  const savedProfile = context?.userProfile || {};
  const allowProfileReuse = !best || hasRecommendationCue(q);
  if (allowProfileReuse && entities.age == null && savedProfile.age != null) entities.age = Number(savedProfile.age);
  if (allowProfileReuse && !entities.user_category && savedProfile.category) entities.user_category = savedProfile.category;
  if (allowProfileReuse && !entities.location && savedProfile.district) entities.location = savedProfile.district;

  const semantic = semanticClassify(question, entities, context);
  let intent = semantic.intent;
  if (isDicQuery) intent = 'ASK_PROCESS';

  // A definition/full-form question can legitimately target a concept record
  // whose canonical token is shared with one or more scheme keywords. When the
  // resolver found exactly one concept-definition record, promote that record
  // rather than falling back to a generic recommendation/clarification path.
  if (intent === 'DEFINE_CONCEPT' && !entities.entity_id && Array.isArray(candidates) && candidates.length) {
    const conceptCandidates = candidates.filter(c => (c.raw || c).service_subtype === 'concept_definition');
    if (conceptCandidates.length === 1) {
      const c = conceptCandidates[0];
      entities.entity_id = c.id;
      entities.scheme_name = c.name;
      entities.record_type = 'service';
      ambiguous = false;
    }
  }

  const profileView = isProfileViewQuery(q);
  const contextSignal = entities.amount != null || entities.sector || /\b(?:start|starting|business|manufacturing|service|investment|budget|project|textile|garment|handloom|powerloom|silk)\b|\u0935\u093f\u0936\u0947\u0937|\u0935\u094d\u092f\u0935\u0938\u093e\u092f|\u0928\u093f\u0935\u0947\u0936|\u092c\u091c\u091f|\u092a\u0930\u093f\u092f\u094b\u091c\u0928\u093e|\u0935\u0938\u094d\u0924\u094d\u0930/i.test(q);

  // End-to-end advisor phrasing should enter recommendation mode rather than
  // being mistaken for a bare calculation just because an investment amount is
  // present. These turns explicitly ask for a best/suitable scheme plus action
  // outputs such as documents, subsidy and where to apply.
  const advisorBundleCue = /\b(?:mere\s+liye|for\s+me|best\s+scheme|best\s+schemes|suitable|recommend|recommended|documents?|subsidy|kahan\s+apply|where\s+to\s+apply|how\s+to\s+apply)\b|मेरे\s+लिए|सबसे\s+अच्छी|उपयुक्त|दस्तावेज|सब्सिडी|कहाँ\s+आवेदन|कहां\s+आवेदन|कहां\s+अप्लाई|कहाँ\s+अप्लाई/i.test(q);
  const hasBusinessContextForAdvice = Boolean(entities.sector || entities.amount != null || /\b(?:start|starting|business|enterprise|unit|investment|project)\b|\u0935\u094d\u092f\u0935\u093e\u092f|\u0909\u0926\u094d\u092f\u092e|\u0928\u093f\u0935\u0947\u0936|\u092a\u0930\u093f\u092f\u094b\u091c\u0928\u093e/i.test(q));
  // A scheme-specific calculation must remain a calculation even when its wording
  // contains advisor cues such as `subsidy`, `how much`, or `documents`.
  const explicitSchemeCalculation = Boolean((entities.scheme_name || entities.entity_id) && hasCalculationCue(q));
  if (advisorBundleCue && hasBusinessContextForAdvice && !explicitSchemeCalculation && !entities.scheme_name && !entities.entity_id) {
    intent = 'RECOMMEND_SCHEME';
    entities.advisor_bundle = true;
    entities.recommendation_context = { ...(entities.recommendation_context || {}), specific: true, advisorBundle: true };
    // Broad word matches such as `apply` may have produced an earlier
    // clarification candidate list. For an explicit end-to-end advisor request
    // those candidates are noise; let the ranking engine evaluate the canonical
    // scheme registry instead of forcing the user to pick randomly.
    ambiguous = false;
    entities.ambiguous_candidates = [];
    entities.ambiguous_candidate_records = [];
    delete entities.candidates;
    delete entities.scheme_candidates;
  }
  const ageStatementOnly = age != null && /^(?:meri\s+(?:age|umar)|मेरी\s+(?:उम्र|आयु))\s*(?:is\s*)?\d{1,3}\s*(?:years?|yrs?|saal|साल|वर्ष)?\s*(?:hai|he|है)?\s*[.!?]?$/iu.test(q);
  const ageOnlyUtterance = ageStatementOnly || (age != null && !entities.user_name_to_set && !entities.user_district_to_set && !entities.user_category && !hasRecommendationCue(q) && !hasCompareCue(q) && !hasCalculationCue(q) && !contextSignal && !entities.scheme_name && !entities.entity_id);
  const profileUpdate = explicitProfileUpdate && !ageOnlyUtterance && !hasRecommendationCue(q) && !hasCompareCue(q) && !hasEligibilityCue(q) && !contextSignal;
  if (!profileUpdate && intent === 'PROFILE_UPDATE') intent = 'INFO_GET';
  if (profileView) {
    intent = 'PROFILE_VIEW';
    entities.profile_view = true;
  } else if (profileUpdate) {
    intent = 'PROFILE_UPDATE';
    entities.profile_update = normalizeProfileFields(entities);
  }

  if (hasListCue(q)) intent = 'LIST_ALL';
  const eligibilityCueLocal = hasEligibilityCue(q) && !hasRecommendationCue(q) && !/\b(?:documents?|papers?|proof|portal|website|url|process|procedure|apply|application|calculate|calculation|subsidy|grant|loan amount|kitna|kitni|paisa)\b|\u0926\0938\u094d\0924\u093e\0935\0947\091c|\u092a\094b\0930\094d\091f\0932|\u092a\094d\0930\0915\094d\0930\093f\092f\093e|\u0938\092c\094d\0938\093f\0921\0940|\u0917\0923\0928\093e/i.test(q);
  const standaloneAgeQuery = age != null && !entities.scheme_name && !entities.entity_id && !hasCalculationCue(q) && !eligibilityCueLocal && !profileView && !profileUpdate;
  const ageRecommendation = standaloneAgeQuery || (age != null && hasRecommendationCue(q) && !hasCalculationCue(q) && !eligibilityCueLocal);
  if (ageRecommendation) {
    intent = 'RECOMMEND_SCHEME';
    entities.ask_age_based_recommendation = true;
    // Age-based recommendation is a list/filter request, not an ambiguous
    // single-entity lookup. Discard weak search candidates created by generic
    // words such as "scheme", "yojana", "kaunsi" or age phrasing.
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.scheme_id;
    delete entities.record_type;
    delete entities.candidates;
    delete entities.scheme_candidates;
    delete entities.ambiguous_candidates;
    ambiguous = false;
    candidates = [];
    best = null;
    delete entities.amount;
    delete entities.amount_unit;
  } else if (eligibilityCueLocal && (entities.entity_id || entities.scheme_name) && !hasCompareCue(q)) {
    intent = 'CHECK_ELIGIBILITY';
  }

  // Category-selection questions that contain financial words such as
  // "subsidy scheme kaunsi hai?" are not calculations unless an amount/input
  // is actually supplied. Keep the routing generic and data-independent.
  const specificRecommendationContext = hasSpecificRecommendationContext(question, records, entities) || (entities.user_category && /\b(?:benefit|benefits|fayda|fayde|advantage|support|extra)\b|लाभ|फायदा|सहायता/i.test(q) && !entities.scheme_name && !entities.entity_id);
  const genericBestQuery = /^(?:best\s+(?:scheme|yojana|plan|loan)|which\s+(?:scheme|yojana|plan)\s+is\s+best|what\s+is\s+the\s+best\s+(?:scheme|yojana|plan)|सबसे\s+अच्छी\s+योजना(?:\s+कौन\s+सी(?:\s+है)?)?|कौन\s+सी\s+योजना\s+सबसे\s+अच्छी(?:\s+है)?)/i.test(q);
  if (genericBestQuery && !entities.entity_id && !entities.scheme_name && !entities.ask_age_based_recommendation) {
    intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';
  }
  const genericRecommendation = (hasRecommendationCue(q) || intent === 'RECOMMEND_SCHEME') && !entities.scheme_name && !entities.entity_id && !specificRecommendationContext && !hasCompareCue(q) && !entities.ask_age_based_recommendation;
  if (genericRecommendation) intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';

  const lowInfoCategory = !entities.scheme_name && !entities.entity_id &&
    isBroadLowInformationQuery(q) && !hasCompareCue(q) && !specificRecommendationContext;
  if (lowInfoCategory && entities.amount == null && !entities.ask_age_based_recommendation) {
    intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';
  } else if (!entities.entity_id && !entities.scheme_name && specificRecommendationContext && !hasDirectCalculationCue(q) && !hasCompareCue(q) && !eligibilityCueLocal && !genericRecommendation) {
    intent = 'RECOMMEND_SCHEME';
  }

  if (intent === 'RECOMMEND_SCHEME' && entities.age != null && !entities.ask_age_based_recommendation) {
    entities.ask_age_based_recommendation = true;
  }

  if (hasCompareCue(q)) {
    const explicitComparisonRecords = resolveExplicitComparisonRecords(question, records);
    if (explicitComparisonRecords.length >= 2 && !explicitComparisonRecords.ambiguities?.length) {
      intent = 'COMPARE_SCHEMES';
      entities.compare_entities = explicitComparisonRecords.slice(0, 3).map(x => ({name:x.name,id:x.id,type:x.type}));
      entities.scheme1 = entities.compare_entities[0].name;
      entities.scheme2 = entities.compare_entities[1].name;
      delete entities.ambiguous_candidates;
    } else if (explicitComparisonRecords.ambiguities?.length) {
      const idsByChunk = explicitComparisonRecords.ambiguities.map(([chunk, ids]) => ({
        chunk,
        ids: [...new Set(ids)]
      }));
      const groups = idsByChunk.map(g => ({
        key: g.chunk,
        label: /mukhyamantri/i.test(g.chunk) ? 'मुख्यमंत्री' : (/^odop$/i.test(g.chunk) ? 'ODOP' : g.chunk),
        candidates: records.filter(r => g.ids.includes(String(r.id || r.scheme_id))).slice(0, 6)
          .map(r => ({id:r.id || r.scheme_id,name:r.name,type:r.record_type || 'scheme',raw:r}))
      })).filter(g => g.candidates.length > 1);
      entities.ambiguous_comparison_groups = groups;
      // Backward-compatible first group fields for existing consumers.
      if (groups[0]) {
        entities.ambiguous_candidates = groups[0].candidates.map(r => r.name).filter(Boolean);
        entities.ambiguous_candidate_records = groups[0].candidates;
      }
      const resolvedComparison = explicitComparisonRecords.filter(Boolean);
      if (resolvedComparison.length) {
        entities.comparison_fixed_entities = resolvedComparison.slice(0, 2).map(x => ({
          id: x.id, name: x.name, type: x.type || 'scheme'
        }));
      }
      intent = groups.length ? 'AMBIGUOUS_COMPARISON_TARGET' : 'UNKNOWN';
      delete entities.compare_entities;
      delete entities.scheme1;
      delete entities.scheme2;
    } else {
      intent = 'UNKNOWN';
    }
  }

  // Recommendation beats financial wording when the user explicitly asks “best/which”.
  const eligibilityCue = eligibilityCueLocal;
const hinglishAgeEligibilityCue = /\b(?:umr|umar|kitni umr|kitni umar|age kitni|age limit kitni|kitne saal|kitne sal)\b/i.test(q);
if (entities.scheme_name && (eligibilityCue || hinglishAgeEligibilityCue) && !hasCompareCue(q)) intent='CHECK_ELIGIBILITY';

  else if (!genericRecommendation && !genericBestQuery && hasRecommendationCue(q) && !hasDirectCalculationCue(q) && !hasCompareCue(q)) intent='RECOMMEND_SCHEME';
  else if (hasDirectCalculationCue(q) && entities.amount != null && !hasRecommendationCue(q) && !eligibilityCue && !hasCompareCue(q) && !/\b(?:apply|application|process|procedure|portal|document|eligible|eligibility)\b|आवेदन|प्रक्रिया|दस्तावेज|पात्रता/i.test(q)) intent='CALCULATE';
  if ((eligibilityCue || hinglishAgeEligibilityCue) && entities.scheme_name && !entities.ask_age_based_recommendation) intent='CHECK_ELIGIBILITY';
  // Profile commands always win over scheme/entity routing.
  if (profileView) intent = 'PROFILE_VIEW';
  else if (profileUpdate) intent = 'PROFILE_UPDATE';
  if (profileView || profileUpdate) {
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
    delete entities.scheme_candidates;
    delete entities.ambiguous_candidates;
  }

  if (!entities.scheme_name && !ambiguous && followUpCue && context?.activeEntity?.id && !profileView && !profileUpdate) {
    const active = records.find(r => String(r.id || r.scheme_id) === String(context.activeEntity.id));
    if (active) { entities.scheme_name=active.name; entities.entity_id=active.id || active.scheme_id; entities.record_type=active.record_type === 'Service' ? 'service' : 'scheme'; }
  }
  // Comparison resolution is finalized above from explicit, ambiguity-aware records.

  if (intent === 'UNKNOWN' && entities.scheme_name) intent='INFO_GET';
  if (intent === 'UNKNOWN' && ambiguous) intent='AMBIGUOUS_SCHEME_MATCH';

  // Low-information category queries such as "loan scheme kaunsi hai?" must not
  // silently fall through to fuzzy search and select an arbitrary scheme.
  // Ask for the missing user goal/context instead. This rule is intentionally
  // generic and contains no scheme/service names or business facts.
  if (!entities.scheme_name && !entities.entity_id && (isBroadLowInformationQuery(q) || genericOnlyQuery) && !hasCompareCue(q) && !entities.ask_age_based_recommendation && !specificRecommendationContext) {
    intent = (ambiguous || genericCandidates.length > 1) ? 'AMBIGUOUS_SCHEME_MATCH' : 'LOW_CONFIDENCE_CATEGORY_QUERY';
  }

  if (intent === 'UNKNOWN' && !genericOnlyQuery) {
    const c = searchAndFilterSchemes(question, records.filter(x=>!x._isService), {limit:getSearchConfig().highPrecisionLimit,minScore:getSearchConfig().highPrecisionMinScore});
    if (c.length === 1 && hasStrongEntityMention(question, c[0])) {
      entities.scheme_name=c[0].name; entities.entity_id=c[0].scheme_id; intent='INFO_GET';
    } else if (c.length > 1 && c[0].score > c[1].score * 1.5 && hasStrongEntityMention(question, c[0])) {
      entities.scheme_name=c[0].name; entities.entity_id=c[0].scheme_id; intent='INFO_GET';
    } else {
      const domainCue = /\b(?:scheme|yojana|loan|subsidy|grant|funding|business|enterprise|msme|udyam|dic|industry|manufacturing|service|certificate|portal|documents?|process|interest|help|madad|government|sarkari)\b|योजना|स्कीम|लोन|सब्सिडी|अनुदान|बिजनेस|व्यवसाय|उद्योग|सरकारी|मदद|पोर्टल|दस्तावेज|प्रक्रिया|ब्याज/i.test(q);
      if (domainCue) intent='LOW_CONFIDENCE_CATEGORY_QUERY';
    }
  }

  if (!entities.scheme_name && !entities.entity_id && intent === 'UNKNOWN' && !profileView && !profileUpdate && !hasCompareCue(q)) {
    const domainCue = /\b(?:scheme|yojana|loan|subsidy|grant|funding|business|enterprise|msme|udyam|dic|industry|manufacturing|service|certificate|portal|documents?|process|interest|help|madad|government|sarkari)\b|योजना|स्कीम|लोन|सब्सिडी|अनुदान|बिजनेस|व्यवसाय|उद्योग|सरकारी|मदद|पोर्टल|दस्तावेज|प्रक्रिया|ब्याज/i.test(q);
    if (domainCue) intent='LOW_CONFIDENCE_CATEGORY_QUERY';
  }

  // Final generic-best guard: even if weak semantic evidence later introduced a
  // recommendation intent, a context-free "best scheme" question must clarify.
  if (genericBestQuery && !entities.scheme_name && !entities.entity_id && !entities.ask_age_based_recommendation) {
    intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';
  }

  // Final recommendation-context gate: a user supplying a meaningful category
  // plus a benefits/advantage question is asking for scheme suitability, not
  // merely saving a profile fact. Keep this generic and data-driven.
  if (specificRecommendationContext && !entities.scheme_name && !entities.entity_id && !hasCompareCue(q) && !hasDirectCalculationCue(q) && !eligibilityCueLocal && !profileView && !profileUpdate) {
    intent = 'RECOMMEND_SCHEME';
  }

  // Financing + subsidy without a named target is a recommendation query.
  if (!entities.scheme_name && !entities.entity_id && /\b(?:loan|credit|finance|funding|लोन|ऋण|वित्त|पैसा)\b/i.test(q) && /\b(?:subsidy|grant|assistance|सब्सिडी|अनुदान|सहायता)\b/i.test(q)) {
    intent = 'RECOMMEND_SCHEME';
    entities.recommendation_context = { ...(entities.recommendation_context || {}), financingAndSubsidy: true };
  }

  // FINAL AMBIGUITY GATE: ambiguity is a routing gate and must not be
  // overridden by later intent cues such as subsidy/loan/process/portal.
  // Explicit comparisons remain a specialized multi-entity path.
  // Parameter-only fragments (amount/category/age without a target entity) are
  // incomplete queries. Never let search fallback invent a target scheme.
  const parameterOnly = !entities.scheme_name && !entities.entity_id && !ambiguous && !profileView && !profileUpdate &&
    !hasCompareCue(q) && (entities.amount != null || entities.user_category || entities.age != null || entities.location) &&
    !entities.ask_age_based_recommendation && !hasRecommendationCue(q) && !specificRecommendationContext;
  if (parameterOnly) intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';

  const recommendationIntent = intent === 'RECOMMEND' || intent === 'RECOMMENDATION' || entities.ask_age_based_recommendation || hasRecommendationCue(q);
  const allowAmbiguousRecommendation = recommendationIntent && (specificRecommendationContext || entities.ask_age_based_recommendation === true);
  if (ambiguous && !['COMPARE_SCHEMES','AMBIGUOUS_COMPARISON_TARGET'].includes(intent) && !profileView && !profileUpdate && !hasListCue(q) && !allowAmbiguousRecommendation) {
    intent = 'AMBIGUOUS_SCHEME_MATCH';
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
  }

  if (genericBestQuery && !entities.scheme_name && !entities.entity_id && !entities.ask_age_based_recommendation) {
    intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';
  }

  // Listing requests intentionally embrace multiple matches rather than
  // selecting a single record. This is a generic intent/ambiguity resolution.
  if (hasListCue(q)) {
    intent = 'LIST_ALL';
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
    delete entities.ambiguous_candidates;
    delete entities.ambiguous_candidate_records;
  }

  // Optional AI advisory layer: only fill facts that deterministic parsing did not
  // already establish. The AI layer never overrides a clear deterministic intent.
  const aiEnabled = String(process.env.AI_ENABLED || '').toLowerCase() === 'true';
  const aiMode = aiEnabled ? String(process.env.AI_UNDERSTANDING_MODE || (String(process.env.USE_OLLAMA || '').toLowerCase() === 'true' ? 'advisory' : 'shadow')).toLowerCase() : 'shadow';
  const ai = context?.questionUnderstanding;
  const aiConfidence = Number(ai?.ai?.confidence ?? ai?.confidence ?? 0);
  if (aiMode === 'advisory' && ai && aiConfidence >= 0.90) {
    const aiEntities = ai.entities || {};
    if (entities.age == null && Number.isFinite(Number(aiEntities.age))) {
      const a = Number(aiEntities.age);
      if (a >= 0 && a <= 120) entities.age = a;
    }
    if (entities.amount == null && Number.isFinite(Number(aiEntities.amount)) && Number(aiEntities.amount) > 0) {
      entities.amount = Number(aiEntities.amount);
      if (aiEntities.amountUnit) entities.amount_unit = aiEntities.amountUnit;
    }
    if (!entities.user_name_to_set && aiEntities.name) entities.user_name_to_set = String(aiEntities.name).trim();
    if (!entities.user_district_to_set && aiEntities.district) entities.user_district_to_set = String(aiEntities.district).trim();

    // AI may identify a concrete scheme, but the registry remains authoritative.
    if (!entities.entity_id && !entities.scheme_name) {
      const hintedId = aiEntities.specificSchemeId || aiEntities.entity_id || null;
      const hintedName = aiEntities.specificScheme || aiEntities.specificSchemeName || aiEntities.scheme_name || null;
      let match = null;
      if (hintedId) {
        match = records.find(r => String(r.id || r.scheme_id) === String(hintedId));
      }
      if (!match && hintedName) {
        const normName = norm(hintedName);
        const candidatesByName = records.filter(r => [r.name, r.name_hi, r.short_name].filter(Boolean).some(v => norm(v) === normName));
        if (candidatesByName.length === 1) match = candidatesByName[0];
      }
      if (match) {
        entities.entity_id = match.id || match.scheme_id;
        entities.scheme_name = match.name || match.scheme_name || match.title;
        entities.record_type = match._isService || match.record_type === 'Service' ? 'service' : 'scheme';
      }
    }
    entities.ai_advisory = { source: ai.source || 'ai', confidence: aiConfidence };
  }

  // A standalone personal-age statement remains a profile fact, but it also
  // intentionally enters the age-based recommendation flow. This final guard
  // runs after all generic low-information gates so they cannot downgrade it.
  if (ageOnlyUtterance) {
    intent = 'RECOMMEND_SCHEME';
    entities.ask_age_based_recommendation = true;
  }


  // F9 URL identity guard:
  // A bare URL or a procedural sentence containing only a URL must not
  // become an entity identity through portal/source metadata.
  const urlIdentityGuard = (() => {
    const text = String(question || '').normalize('NFKC').trim();

    const urls = text.match(new RegExp('https?://[^\\s<>()]+', 'gi')) || [];
    if (!urls.length) return false;

    const withoutUrls = text
      .replace(new RegExp('https?://[^\\s<>()]+', 'gi'), ' ')
      .replace(/[()[\\]{}.,:;!?]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

    const canonicalIdentityMentioned = (records || []).some(r => {
      const values = [
        r?.id,
        r?.name,
        r?.name_hi,
        r?.short_name
      ].filter(Boolean).map(v =>
        String(v).normalize('NFKC').toLowerCase().trim()
      );

      return values.some(v => v.length >= 3 && withoutUrls.includes(v));
    });

    const genericUrlWords = new Set([
      'visit','the','official','portal','website','url','official portal',
      'official website','official url','link','please','see','this','that',
      'is','at','on','from','to','for','me','mein','par','pe','site',
      'open','go','check'
    ]);

    const genericUrlTokenText = withoutUrls
      .split(/\s+/)
      .map(x => x.trim())
      .filter(Boolean);

    const onlyGenericUrlSentence =
      withoutUrls === '' ||
      (
        genericUrlTokenText.length > 0 &&
        genericUrlTokenText.every(word => genericUrlWords.has(word))
      );

    return !canonicalIdentityMentioned && onlyGenericUrlSentence;
  })();

  if (urlIdentityGuard) {
    best = null;
    candidates = [];
    ambiguous = false;

    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
    delete entities.scheme_candidates;
    delete entities.candidates;
  }

  // Final leading-identity lock: when the user's question starts with a canonical
  // record identity/keyword, preserve that subject through planning. This prevents
  // a secondary scheme name later in the sentence (for example a formula that must
  // NOT be borrowed) from replacing the actual subject. Comparison intent remains
  // separate and can still resolve multiple explicit records.
  const leadingIdentityRecord = (() => {
    const qq = String(question || '').toLowerCase().normalize('NFKC').trim();
    const canonical = [];
    const supporting = [];
    for (const raw of (records || [])) {
      const canonicalValues = [raw.id, raw.short_name, raw.name, raw.name_hi]
        .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim()).filter(v => v.length >= 3);
      const supportingValues = [
        ...(Array.isArray(raw.aliases) ? raw.aliases : []),
        ...(Array.isArray(raw.synonyms) ? raw.synonyms : []),
        ...(Array.isArray(raw.keywords) ? raw.keywords : []),
        ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : []),
        ...(Array.isArray(raw.hinglish_queries) ? raw.hinglish_queries : []),
        ...(Array.isArray(raw.typo_variants) ? raw.typo_variants : [])
      ].map(v => String(v).toLowerCase().normalize('NFKC').trim()).filter(v => v.length >= 3);
      const findHit = values => values.filter(v => qq === v || qq.startsWith(v + ' ') || qq.startsWith(v + ' me') || qq.startsWith(v + ' mein') || qq.startsWith(v + ' में')).sort((a,b) => b.length - a.length)[0];
      const cHit = findHit(canonicalValues);
      if (cHit) {
        const cWords = cHit.split(/\s+/).filter(Boolean);
        const nonGeneric = cWords.filter(w => !GENERIC_ENTITY_TOKENS.has(w));
        const genericFamilyOnly = Boolean(entities?.ambiguous_candidate_records?.length > 1) && nonGeneric.length === 0;
        if (!genericFamilyOnly) canonical.push({ raw, hit:cHit });
      }
      const sHit = findHit(supportingValues);
      if (sHit) supporting.push({ raw, hit:sHit });
    }
    // Canonical identity always outranks supporting content. Supporting aliases
    // are only a fallback when no canonical record is anchored by the turn.
    canonical.sort((a,b) => b.hit.length - a.hit.length);
    if (canonical.length) return canonical[0].raw;
    supporting.sort((a,b) => b.hit.length - a.hit.length);
    return supporting.length ? supporting[0].raw : null;
  })();
  if (leadingIdentityRecord) {
    entities.entity_id = leadingIdentityRecord.id || leadingIdentityRecord.scheme_id;
    entities.scheme_name = leadingIdentityRecord.name || leadingIdentityRecord.scheme_name || leadingIdentityRecord.title;
    entities.record_type = leadingIdentityRecord._isService || leadingIdentityRecord.record_type === 'Service' ? 'service' : 'scheme';
    entities.entityResolutionSource = 'leading_identity_final';
    if (!entities.compare_entities?.length) {
      entities.candidates = Array.isArray(entities.candidates) ? entities.candidates : [];
    }
  }

  // Final definition-subject recovery: in natural questions the subject may not
  // be the first token ("What is TReDS?", "treds kya hota h"). A dedicated
  // concept-definition record whose canonical identity token/phrase occurs in the
  // question is stronger than a non-concept record that only mentions the term in
  // keywords/common_questions. This is generic and data-driven.
  if (definitionTurn) {
    const conceptHits = records
      .filter(r => r?.service_subtype === 'concept_definition')
      .flatMap(r => {
        const vals = [r.id, r.name, r.name_hi, r.short_name]
          .filter(Boolean).map(v => norm(v)).filter(v => v.length >= 3);
        const hit = vals.filter(v => q.includes(v)).sort((a,b) => b.length - a.length)[0];
        return hit ? [{ r, hit }] : [];
      })
      .sort((a,b) => b.hit.length - a.hit.length);
    if (conceptHits.length) {
      const topLength = conceptHits[0].hit.length;
      const owners = [...new Map(conceptHits.filter(x => x.hit.length === topLength).map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
      if (owners.length === 1) {
        const r = owners[0];
        entities.entity_id = r.id || r.scheme_id;
        entities.scheme_name = r.name || r.scheme_name || r.title;
        entities.record_type = 'service';
        entities.entityResolutionSource = 'concept_definition_identity';
        delete entities.scheme_candidates;
        delete entities.candidates;
        delete entities.ambiguous_candidates;
        delete entities.ambiguous_candidate_records;
        ambiguous = false;
        candidates = [{ id: entities.entity_id, name: entities.scheme_name, type: 'service', raw: r }];
        best = candidates[0];
        intent = 'DEFINE_CONCEPT';
      }
    }
  }

  delete entities.explicit_age;
  entities.recommendation_context = { specific: specificRecommendationContext, generic: genericRecommendation };
  const planner = makePlan(question, entities);

  // Final exact-identity safety net: after all ambiguity/recommendation gates,
  // restore a uniquely-owned explicit identity if one was present in the turn.
  // This prevents universal family ambiguity from overriding clear identities
  // such as `CM-YUVA` in portal/apply/eligibility questions. Comparison queries
  // remain excluded because they are intentionally multi-target.
  if (exactUniqueIdentity && !hasCompareCue(q) && !urlIdentityGuard) {
    entities.entity_id = exactUniqueIdentity.id;
    entities.scheme_name = exactUniqueIdentity.name;
    entities.record_type = exactUniqueIdentity.type;
    entities.entityResolutionSource = entities.entityResolutionSource || 'exact_unique_final';
    entities.candidates = [exactUniqueIdentity];
    entities.scheme_candidates = [exactUniqueIdentity.name];
    delete entities.ambiguous_candidates;
    delete entities.ambiguous_candidate_records;
    ambiguous = false;
    best = exactUniqueIdentity;
    candidates = [exactUniqueIdentity];

    // If an earlier family gate forced a generic ambiguity intent, recover the
    // semantic intent from the user's explicit action cue.
    if (intent === 'AMBIGUOUS_SCHEME_MATCH' || intent === 'LOW_CONFIDENCE_CATEGORY_QUERY' || intent === 'UNKNOWN') {
      if (hasEligibilityCue(q)) intent = 'CHECK_ELIGIBILITY';
      else if (hasDirectCalculationCue(q)) intent = 'CALCULATE';
      else if (/\b(?:portal|website|url|site)\b|पोर्टल|वेबसाइट/i.test(q)) intent = 'INFO_GET';
      else if (/\b(?:process|apply|application|documents?|papers?|proof)\b|प्रक्रिया|आवेदन|अप्लाई|दस्तावेज|कागजात/i.test(q)) intent = 'ASK_PROCESS';
      else intent = 'INFO_GET';
    }
  }

  // F9 FINAL FAIL-CLOSED URL IDENTITY GUARD:
  // A URL-only / generic procedural URL sentence must never leave a
  // scheme/service entity identity behind after any earlier resolver pass.
  if (urlIdentityGuard) {
    delete entities.scheme_name;
    delete entities.entity_id;
    delete entities.record_type;
    delete entities.scheme_candidates;
    delete entities.candidates;
    delete entities.entity;
    delete entities.activeEntity;
    delete entities.entity_name;
    delete entities.service_name;
  }

  if (!ambiguous && planner.intents.length === 1 && planner.intents[0] === 'CALCULATE' && (intent === 'UNKNOWN' || intent === 'INFO_GET')) {
    intent = 'CALCULATE';
  } else if (intent === 'UNKNOWN' && planner.intents.length === 1 && !ambiguous) {
    intent = planner.intents[0];
  }
  // Final canonical identity restoration. This is deliberately last so a later
  // universal-family gate can never turn an explicitly named unique scheme into
  // a clarification request. It is skipped for true comparison turns.
  const finalExactIdentity = (!hasCompareCue(q) && !urlIdentityGuard)
    ? findExactUniqueSchemeIdentity(question, resolutionRecords) : null;
  if (finalExactIdentity) {
    entities.entity_id = finalExactIdentity.id;
    entities.scheme_name = finalExactIdentity.name;
    entities.record_type = finalExactIdentity.type;
    entities.entityResolutionSource = 'exact_unique_final';
    entities.candidates = [{ id:finalExactIdentity.id, name:finalExactIdentity.name, type:finalExactIdentity.type, raw:finalExactIdentity.raw }];
    entities.scheme_candidates = [finalExactIdentity.name];
    delete entities.ambiguous_candidates;
    delete entities.ambiguous_candidate_records;
    delete entities.ambiguous_recommended_id;
    ambiguous = false;
    if (['AMBIGUOUS_SCHEME_MATCH','LOW_CONFIDENCE_CATEGORY_QUERY','UNKNOWN','RECOMMEND_SCHEME'].includes(intent)) {
      if (hasEligibilityCue(q)) intent = 'CHECK_ELIGIBILITY';
      else if (hasDirectCalculationCue(q)) intent = 'CALCULATE';
      else if (/\b(?:portal|website|url|site)\b|पोर्टल|वेबसाइट/i.test(q)) intent = 'INFO_GET';
      else if (/\b(?:process|apply|application|documents?|papers?|proof)\b|प्रक्रिया|आवेदन|अप्लाई|दस्तावेज|कागजात/i.test(q)) intent = 'ASK_PROCESS';
      else intent = 'INFO_GET';
    }
  }

  return {intent, entities, semantic, plan: planner};
}

module.exports = {parseQuery, buildRecordIndex:buildIndex, resolveEntity};



// services/questionUnderstanding.js
// World-class question understanding layer.
// Purpose: interpret the user's meaning into validated structured facts without
// changing the existing scheme/business data. Optional LLM enrichment can be
// enabled through AI_PROVIDER (gemini|deepseek|groq|ollama); deterministic
// understanding remains the safe fallback.

const fs = require('fs');
const { extractIntentWithAI, understandQuestionWithAI } = require('./localLlamaService');
const { aiAllowed, selectedProvider } = require('./aiGate');
const { makePlan, detectIntents } = require('./semanticPlanner');

function cleanMojibake(value) {
  let text = String(value ?? '');
  // Fix common UTF-8-as-Latin1/Windows-1252 mojibake only when it is obvious.
  if (!/[ÃÂà-ÿ]/.test(text)) return text;
  try {
    const repaired = Buffer.from(text, 'latin1').toString('utf8');
    if (repaired && /[\u0900-\u097F]/.test(repaired)) return repaired;
  } catch (_) {}
  return text;
}

function normalize(text) {
  return cleanMojibake(String(text ?? ''))
    .normalize('NFKC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

const EN_NUM = {
  zero:0, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9,
  ten:10, eleven:11, twelve:12, thirteen:13, fourteen:14, fifteen:15, sixteen:16,
  seventeen:17, eighteen:18, nineteen:19, twenty:20, thirty:30, forty:40, fifty:50,
  sixty:60, seventy:70, eighty:80, ninety:90
};
const ROMAN_NUM = {
  zero:0, ek:1, do:2, teen:3, char:4, chaar:4, paanch:5, panch:5, chhah:6, cheh:6,
  saat:7, aath:8, nau:9, dus:10, das:10, gyarah:11, gyaarah:11, baarah:12, barah:12,
  terah:13, chaudah:14, pandrah:15, solah:16, satrah:17, atharah:18, unnis:19,
  bees:20, baees:22, bais:22, teiis:23, teis:23, chaubis:24, chobis:24, pachis:25,
  pachees:25, chabbis:26, sattais:27, athais:28, untees:29, untis:29, tees:30, ikattis:31,
  battis:32, taintees:33, chauntees:34, paintis:35, chhattis:36, saintis:37, adtees:38,
  untalis:39, chalis:40, iktalis:41, bayalis:42, tiralis:43, chawalis:44, paintalis:45,
  cheyalis:46, saintalis:47, adtalis:48, unchaas:49, pachaas:50, ikyavan:51, bavan:52,
  tirpan:53, chauwan:54, pachpan:55, chhappan:56, sattavan:57, athavan:58, unsath:59, saath:60
};

function parseWordNumber(text) {
  const s = normalize(text).toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/-/g,' ');
  const tokens = s.split(/\s+/).filter(Boolean);
  if (!tokens.length) return null;
  let value = 0;
  let found = false;
  for (const token of tokens) {
    if (Object.prototype.hasOwnProperty.call(EN_NUM, token)) { value += EN_NUM[token]; found = true; continue; }
    if (Object.prototype.hasOwnProperty.call(ROMAN_NUM, token)) { value += ROMAN_NUM[token]; found = true; continue; }
  }
  return found && value > 0 ? value : null;
}

function extractAge(text) {
  const q = normalize(text);
  const experienceGuard = /(?:experience|experienc|years?\s+of\s+experience|saal\s+se|saal\s+ka\s+experience|वर्षों?\s+का\s+अनुभव|सालों?\s+से)/i;
  const numericPatterns = [
    /(?:\bage\b|\bumar\b|उम्र|आयु)\s*(?:meri|mera|is|hai|he|:)?\s*(\d{1,3})/i,
    /(?:meri|mera|my)\s+(?:age|umar|उम्र|आयु)\s*(?:is|hai|he|है|:)?\s*(\d{1,3})/i,
    /(\d{1,3})\s*(?:ka|ki|ke)\s*(?:hoon|hun|hu|hai|he|हूँ|हूं|है)/i,
    /(\d{1,3})\s*(?:years?|yrs?|saal|साल|वर्ष)\s*(?:old|ki|ka|ke|k|की|का|के)?/i,
    /(\d{1,3})\s*(?:ki|ka|ke)\s*(?:age|umar|उम्र|आयु)/i,
    /(?:age|umar|उम्र|आयु)\s*(?:meri|mera)?\s*(?:hai|he)?\s*[:=]?\s*(\d{1,3})/i
  ];
  for (const re of numericPatterns) {
    const m = q.match(re);
    if (m && m[1] && !isExperienceNumberAt(q, m.index || 0)) {
      const n = Number(m[1]);
      if (n > 0 && n <= 120) return n;
    }
  }

  // Word-number age expressions: "twenty nine years", "tees saal" etc.
  const wordAge = q.match(/\b([a-z\s-]+?)\s*(?:years?|yrs?|saal|साल|वर्ष)\b/i);
  if (wordAge && !isExperienceNumberAt(q, wordAge.index || 0)) {
    const n = parseWordNumber(wordAge[1]);
    if (n != null && n > 0 && n <= 120) return n;
  }
  const romanAge = q.match(/\b(?:age|umar|उम्र|आयु)\s*(?:meri|mera)?\s*(?:is|hai|he)?\s*([a-z\s-]+?)(?:\b|$)/i);
  if (romanAge) {
    const n = parseWordNumber(romanAge[1]);
    if (n != null && n > 0 && n <= 120) return n;
  }
  return null;
}

function extractExperienceYears(text) {
  const q = normalize(text);
  const numeric = q.match(/(?:experience|experienc|अनुभव)\D{0,12}(\d{1,2})\s*(?:years?|yrs?|saal|साल|वर्ष)/i)
    || q.match(/(\d{1,2})\s*(?:years?|yrs?|saal|साल|वर्ष)\s*(?:se|of experience|experience)/i);
  if (numeric) return Number(numeric[1]);
  const word = q.match(/(?:experience|अनुभव)\D{0,12}([a-z\s-]+?)\s*(?:years?|saal|साल|वर्ष)/i);
  if (word) return parseWordNumber(word[1]);
  return null;
}

function extractAmount(text) {
  const q = normalize(text).replace(/,/g, '');
  const patterns = [
    {re: /(?:₹|rs\.?|inr\s*)?\s*(\d+(?:\.\d+)?)\s*(?:crore|करोड़)/i, mult:100},
    {re: /(?:₹|rs\.?|inr\s*)?\s*(\d+(?:\.\d+)?)\s*(?:lakh|lac|लाख)/i, mult:1},
    {re: /(?:₹|rs\.?|inr)\s*(\d+(?:\.\d+)?)/i, mult:0.00001},
    {re: /\b(\d{4,9})\s*(?:rupees?|rs|रुपये|रुपए)?\b/i, mult:0.00001}
  ];
  for (const p of patterns) {
    const m = q.match(p.re);
    if (!m) continue;
    const n = Number(m[1]);
    if (!Number.isFinite(n) || n <= 0) continue;
    return { amount: n * p.mult, unit: 'lakh', rawValue: n, currency: 'INR' };
  }
  const wordAmount = q.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|करोड़|crore)/i);
  if (wordAmount) {
    const n = Number(wordAmount[1]);
    const isCrore = /crore|करोड़/i.test(wordAmount[0]);
    return { amount: n * (isCrore ? 100 : 1), unit:'lakh', rawValue:n, currency:'INR' };
  }
  return { amount:null, unit:null, rawValue:null, currency:null };
}

function extractName(text) {
  const q = normalize(text);
  const patterns = [
    /(?:my\s+name\s+is|mera\s+naam)\s+([^,.;!?]+?)\s+(?:hai|he)$/i,
    /मेरा\s+नाम\s+([^,.;!?]+?)\s+है$/iu,
    /my\s+name\s*:\s*([^,.;!?]+)$/i
  ];
  for (const re of patterns) { const m=q.match(re); if(m?.[1]) return m[1].trim(); }
  return null;
}

function extractDistrict(text) {
  const q = normalize(text);
  const patterns = [
    /(?:मैं|mai|main|i am|i'm|im)\s+(.+?)\s+(?:से|se|from)\s+(?:हूँ|हूं|hu|hun|hoon|houn|hai|he)$/iu,
    /(?:from|से)\s+([\p{L}][\p{L} .'-]{1,60})$/iu
  ];
  for (const re of patterns) {
    const m = q.match(re);
    if (m?.[1]) return m[1].trim();
  }
  return null;
}

function isProfileView(text) {
  const q = normalize(text).toLowerCase();
  return /\b(?:what(?:\s+is|'s)?\s+my\s+name|who\s+am\s+i|what\s+is\s+my\s+profile|show\s+my\s+profile|my\s+details|my\s+information|my\s+age|my\s+district)\b/i.test(q)
    || /\b(?:mera\s+naam\s+kya\s+hai|main\s+kaun\s+hoon|meri\s+age\s+kya\s+hai|meri\s+umar\s+kya\s+hai|mera\s+profile|meri\s+jankari|meri\s+jaankari|mere\s+details)\b/i.test(q)
    || /(?:मेरा\s+नाम\s+क्या\s+है|मैं\s+कौन\s+हूँ|मेरी\s+उम्र\s+क्या\s+है|मेरा\s+प्रोफाइल|मेरी\s+जानकारी)/iu.test(q);
}

function isProfileUpdate(text, hints = {}) {
  const q = normalize(text);
  const hasUpdate = Boolean(extractName(q) || extractDistrict(q) || extractAge(q) != null || /\b(?:my\s+district|mera\s+jila|main\s+rehta|i\s+live\s+in|i\s+am\s+from)\b|जिला|रहता|रहती/i.test(q));
  const hasQuestion = /\?|\b(?:what|which|how|why|can|eligible|scheme|yojana|loan|subsidy|benefit|process|portal|want|need|business|startup|start|funding)\b|क्या|कौन|कैसे|क्यों|योजना|लोन|सब्सिडी|व्यवसाय|बिजनेस|शुरू|फंडिंग/i.test(q);
  const hasGoal = Boolean(hints.purpose || hints.sector || hints.financingNeed);
  return hasUpdate && !hasQuestion && !hasGoal && !isProfileView(q);
}

function detectPurpose(q) {
  const text = normalize(q).toLowerCase();
  if (/\b(?:new|naya|nayi|start|starting|startup|shuru|launch|kholo|kholna|business start|new business)\b|नया\s+व्यवसाय|नया\s+बिजनेस|शुरू\s+करना/i.test(text)) return 'new_business';
  if (/\b(?:expand|expansion|existing business|business bada|badha|vistaar|upgrade|modernize|modernization)\b|विस्तार|मशीन|अपग्रेड|आधुनिकीकरण/i.test(text)) return 'business_expansion';
  if (/\b(?:working capital|running capital|day to day|cash flow)\b|कार्यशील\s+पूंजी/i.test(text)) return 'working_capital';
  if (/\b(?:machine|machinery|equipment|upgrade machine|tooling)\b|मशीन|उपकरण/i.test(text)) return 'machinery_upgrade';
  if (/\b(?:self\s*employment|selfemployment|rozgar|rojgar|small\s+business|small\s+enterprise|chhota\s+business|support)\b|स्वरोजगार|रोजगार|छोटा\s+व्यवसाय/i.test(text)) return 'self_employment';
  if (/\b(?:training|skill|course|kaushal)\b|प्रशिक्षण|कौशल/i.test(text)) return 'training';
  return null;
}

function detectSector(q) {
  const text = normalize(q);
  if (/power\s*loom|powerloom|bunkar|weaver|handloom|kargha|करघा|बुनकर|हथकरघा|पावरलूम/i.test(text)) return 'powerloom_weaving';
  if (/food\s*processing|food\s*manufactur|processing\s+unit|food\s+unit/i.test(text)) return 'manufacturing';
  if (/manufactur|factory|production|unit|विनिर्माण|उत्पादन|कारखाना/i.test(text)) return 'manufacturing';
  if (/service|सेवा/i.test(text)) return 'service';
  if (/textile|garment|apparel|textile|कपड़ा|परिधान/i.test(text)) return 'textile';
  return null;
}

function detectIntent(text, facts) {
  const q = normalize(text);
  const lower = q.toLowerCase();
  const explicitScheme = facts.specificScheme;

  // A profile-view question is unambiguous unless the same turn also clearly
  // asks which scheme is suitable for the stated age/profile. In that case the
  // recommendation intent must outrank the generic "my age" profile phrase.
  const ageRecommendationCue = facts.age != null && /\b(?:which|what\s+scheme|kaunsi|kaun\s*si|best|suitable|recommend|suggest|mere\s+liye|for\s+me|batao|bataiye)\b|कौन\s+सी|कौनसी|मेरे\s+लिए|सुझाव|बताइए|बताओ/i.test(lower);
  if (facts.profileView && !ageRecommendationCue) return 'PROFILE_VIEW';

  if (/\b(?:vs|v\/s|versus|compare|comparison|difference|better)\b|तुलना|अंतर|बनाम|के बीच|कौन\s+बेहतर/i.test(lower)) return 'COMPARE_SCHEMES';

  const eligibilityPhrase = /(?:\beligible\b|\beligibility\b|\bqualify\b|\bwho\s+can\b|\bwho\s+can\s+take\b|\bwho\s+can\s+get\b|\bwho\s+can\s+apply\b|\bcan\s+i\s+apply\b|\bam\s+i\s+eligible\b|\bpatra\b|\bpatrata\b|\bpātra\b|\bkaun\s+le\s+sakta\b|\bkaun\s+le\s+sakte\b|\bkaun\s+le\b|age\s+limit|minimum\s+age|maximum\s+age|can\s+.*\s+apply|can\s+.*\s+get|can\s+.*\s+take|\ble\s+sakta\s+hai\b|\bmil\s+sakta\s+hai\b|पात्र|पात्रता|योग्य|कौन\s+पात्र|उम्र\s+सीमा|आयु\s+सीमा|कितनी\s+उम्र|कितनी\s+आयु|ले\s+सकता|मिल\s+सकता|लाभ\s+ले\s+सकता)/i.test(lower);
  if (eligibilityPhrase && explicitScheme) return 'CHECK_ELIGIBILITY';

  const documentsPhrase = /\b(?:documents?|papers?|proof|what\s+documents|papers\s+needed|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|काग़ज़|प्रमाण/i.test(lower);
  if (documentsPhrase && explicitScheme) return 'LIST_DOCUMENTS';

  const processPhrase = /\b(?:how\s+to\s+apply|application\s+process|process|procedure|registration|apply|application|online\s+form|form|kaise\s+apply|kaise\s+lein|kaise\s+milega|kaise\s+mile)\b|कैसे\s+आवेदन|कैसे\s+लें|ऑनलाइन\s+फॉर्म|फॉर्म|आवेदन|प्रक्रिया|पंजीकरण/i.test(lower);
  if (processPhrase && explicitScheme) return 'ASK_PROCESS';

  if (/\b(?:official\s+portal|portal|website|url)\b|पोर्टल|वेबसाइट/i.test(lower) && explicitScheme) return 'ASK_PORTAL';

  const amount = facts.amount;
  if (explicitScheme && facts.explicitCalculation && (amount != null || /calculate|calculation|compute|गणना/i.test(lower))) return 'CALCULATE';

  if (/\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|details|information|about|benefits?|fayda|fayde|kya\s+hai|kya\s+he)\b|क्या\s+है|क्या\s+होता|पूरा\s+नाम|पूर्ण\s+रूप|जानकारी|लाभ|फायदे/i.test(lower) && explicitScheme) return 'INFO_GET';
  if (/\b(?:full\s+form|expansion|meaning|define|definition)\b|पूरा\s+नाम|पूर्ण\s+रूप|अर्थ|मतलब/i.test(lower)) return 'DEFINE_CONCEPT';

  const amountValue = facts.amount;
  const financingPhrase = /\b(?:loan|credit|finance|funding|loan\s+chahiye|loan\s+needed|paisa\s+chahiye|रुपये|ऋण|लोन)\b/i.test(lower);
  const asksWhich = /\b(?:which|what|kaunsi|kaun\s*si|best|suitable|recommend|suggest|mere\s+liye|for\s+me|what\s+scheme|batao|bataiye)\b|कौन\s+सी|कौनसी|मेरे\s+लिए|सुझाव|बताइए|बताओ/i.test(lower);
  //const financialCalcCue = /\b(?:subsidy|grant|contribution|margin\s+money|loan\s+amount|funding|calculate|calculation|compute|kitna|kitni|how\s+much|rate|percentage)\b|सब्सिडी|अनुदान|योगदान|मार्जिन|ऋण|कितना|कितनी|गणना|प्रतिशत/i.test(lower);
  const financialCalcCue = /(?:subsidy|grant|contribution|margin\s+money|loan\s+amount|funding|calculate|calculation|compute|kitna|kitni|कितना|कितनी|सब्सिडी|अनुदान).*?(?:मिल|मिलेगी|मिलेगा|loan|लोन|प्रोजेक्ट)/i.test(lower) ||
  /(?:कितनी|कितना|kitni|kitna).*?(?:subsidy|सब्सिडी|अनुदान)/i.test(lower);
  if (financingPhrase && amountValue != null && !facts.purpose && !explicitScheme && !asksWhich) return 'FINANCING_CLARIFICATION';
  if (!explicitScheme && financialCalcCue && !facts.purpose && !facts.sector && !asksWhich && (amountValue != null || /\b(?:loan\s+amount|subsidy|grant|contribution|margin\s+money|kitna|kitni|how\s+much)\b/i.test(lower))) return 'CALCULATION_CLARIFICATION';
  if (facts.explicitCalculation && amountValue != null && !explicitScheme) return 'CALCULATION_CLARIFICATION';
  if (facts.ageOnly) return 'RECOMMEND_SCHEME';
  if (facts.purpose || facts.sector || asksWhich || (amountValue != null && financingPhrase)) return 'RECOMMEND_SCHEME';
  if (facts.explicitCalculation && amountValue != null) return 'CALCULATE';
  if (explicitScheme) return 'INFO_GET';

  // Profile updates are lowest priority only when the turn does not carry
  // another substantive intent. This lets "my name is X, I need a loan"
  // both save the name and ask the right financing clarification.
  if (facts.profileUpdate) return 'PROFILE_UPDATE';

  return 'LOW_CONFIDENCE_CATEGORY_QUERY';
}

const GENERIC_ALIAS_WORDS = new Set([
  'loan','loans','credit','subsidy','grant','funding','finance','financial','assistance','support','business',
  'scheme','schemes','yojana','yojnaye','plan','plans','benefit','benefits','documents','document','process',
  'application','apply','portal','website','training','project','investment','amount','money','paisa','paise',
  'interest','rate','contribution','share','margin','manufacturing','service','powerloom','handloom','weaver',
  'loan chahiye','business loan','scheme chahiye','yojana chahiye','पावरलूम','बुनकर','करघा','हथकरघा','पावर loom','योजना','स्कीम','लोन','सब्सिडी','ऋण','बिजनेस','व्यवसाय'
]);
const ACRONYM_HI = {
  a:'ए', b:'बी', c:'सी', d:'डी', e:'ई', f:'एफ', g:'जी', h:'एच', i:'आई', j:'जे', k:'के', l:'एल', m:'एम',
  n:'एन', o:'ओ', p:'पी', q:'क्यू', r:'आर', s:'एस', t:'टी', u:'यू', v:'वी', w:'डब्ल्यू', x:'एक्स', y:'वाई', z:'जेड'
};
function acronymVariants(id) {
  const raw = String(id || '').trim().toLowerCase();
  if (!/^[a-z]{3,10}$/.test(raw)) return [];
  const joined = raw.split('').map(ch => ACRONYM_HI[ch] || '').join('');
  const spaced = raw.split('').map(ch => ACRONYM_HI[ch] || '').join(' ');
  return [joined, spaced].filter(Boolean);
}

function isExperienceNumberAt(text, index) {
  const start = Math.max(0, Number(index || 0) - 12);
  const end = Math.min(text.length, Number(index || 0) + 16);
  const local = text.slice(start, end);
  return /(?:experience|experienc|अनुभव)/i.test(local) || /(?:years?|yrs?|saal|साल|वर्ष)\s*(?:se|since|of\s+experience|का\s+अनुभव|से)/i.test(local);
}

function resolveSpecificScheme(question, records) {
  const q = normalize(question).toLowerCase();
  // Phrase-first resolution: a unique multi-word alias such as 'ODOP CFC'
  // outranks shared family tokens such as 'ODOP'.
  const genericWords = new Set(['odop','cfc','spv','scheme','yojana','plan','loan','credit','subsidy','grant','funding','finance','business','training','service','policy','special','general','benefit','benefits','category','age','eligibility','eligible','manufacturing','portal','process','documents','document']);
  const phraseHits = [];
  for (const r of records || []) {
    const aliases = [r.id, r.name, r.name_hi, r.short_name, ...(r.keywords || []), ...(r.colloquial_searches || []), ...(r.hinglish_queries || []), ...(r.typo_variants || [])].filter(Boolean);
    for (const rawAlias of aliases) {
      const alias = normalize(rawAlias).toLowerCase();
      const words = alias.split(/\s+/).filter(Boolean);
      if (words.length < 2 || alias.length < 4 || !q.includes(alias)) continue;
      // Unique multi-word phrases are valid identity evidence even when the
      // individual family tokens are generic (e.g. 'ODOP CFC').
      phraseHits.push({r, alias, score: words.length * 1000 + alias.length});
    }
  }
  if (phraseHits.length) {
    phraseHits.sort((a,b)=>b.score-a.score);
    const top=phraseHits[0];
    const tied=[...new Set(phraseHits.filter(x=>x.score===top.score).map(x=>String(x.r.id || x.r.scheme_id)))];
    if (tied.length===1) {
      return {id:top.r.id || top.r.scheme_id, name:top.r.name || top.r.scheme_name || top.r.title, type:top.r._isService || top.r.record_type === 'Service' ? 'service' : 'scheme', confidence:0.995};
    }
  }
  // Strong explicit identifier anchor first. Only record IDs or true acronym-like
  // aliases are allowed here; generic words such as "subsidy" or "loan" must
  // never bind the question to an unrelated record.
  const explicitHits = [];
  for (const r of records || []) {
    const id = String(r.id || r.scheme_id || '').trim();
    const candidates = [
      {value:id, kind:'id'},
      ...(Array.isArray(r.keywords) ? r.keywords.map(value => ({value, kind:'keyword'})) : []),
      ...(Array.isArray(r.typo_variants) ? r.typo_variants.map(value => ({value, kind:'typo'})) : [])
    ];
    for (const item of candidates) {
      const value = String(item.value || '').trim();
      if (!value) continue;
      const safe = normalize(value).toLowerCase();
      const isId = item.kind === 'id' && /^[a-z]{2,12}-[a-z0-9]{1,12}$/i.test(value);
      const isAcronym = /^[A-Z]{2,12}(?:-[A-Z0-9]{1,12})?$/i.test(value) && (value.includes('-') || value === value.toUpperCase());
      const genericAcronym = new Set(['ODOP','CFC','SPV','MSME']).has(value.toUpperCase());
      if (!isId && (!isAcronym || genericAcronym)) continue;
      const pattern = safe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?:^|\\s|[^a-z0-9])${pattern}(?=$|\\s|[^a-z0-9])`, 'i');
      if (re.test(q)) {
        explicitHits.push({r, score: item.kind === 'id' ? 3000 : 2000 + value.length});
      }
    }
  }
  if (explicitHits.length) {
    explicitHits.sort((a,b)=>b.score-a.score);
    const r = explicitHits[0].r;
    return { id:r.id || r.scheme_id, name:r.name || r.scheme_name || r.title, type:r._isService || r.record_type === 'Service' ? 'service' : 'scheme', confidence:0.99 };
  }
  const hits = [];
  for (const r of records || []) {
    const id = String(r.id || r.scheme_id || '').trim();
    const canonicalValues = [r.id, r.name, r.name_hi, r.short_name].filter(Boolean).map(x=>normalize(x).toLowerCase());
    const aliases = [
      ...canonicalValues,
      ...(Array.isArray(r.keywords) ? r.keywords : []),
      ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
      ...(Array.isArray(r.typo_variants) ? r.typo_variants : []),
      ...acronymVariants(id),
      ...((Array.isArray(r.keywords) ? r.keywords : []).flatMap(k => acronymVariants(k))),
      ...((Array.isArray(r.typo_variants) ? r.typo_variants : []).flatMap(k => acronymVariants(k)))
    ].filter(Boolean).map(x=>normalize(x).toLowerCase());
    let score = 0;
    for (const v of aliases) {
      const compact = v.replace(/\s+/g,' ').trim();
      if (!compact || compact.length < 3) continue;
      const canonical = canonicalValues.includes(compact);
      const isId = id && compact === id.toLowerCase();
      const isRecordAcronym = (/^[a-z]{3,10}$/.test(compact) || /^[a-z]{2,10}-[a-z0-9]{2,10}$/.test(compact)) && (Array.isArray(r.keywords) ? r.keywords.some(k => String(k).trim().toLowerCase() === compact) : false);
      const isHindiAcronym = acronymVariants(id).map(x=>x.toLowerCase()).includes(compact) || (Array.isArray(r.keywords) ? r.keywords.flatMap(k=>acronymVariants(k)).map(x=>x.toLowerCase()).includes(compact) : false);
      const wordCount = compact.split(/\s+/).length;
      if (wordCount === 1 && !canonical && !isId && !isRecordAcronym && !isHindiAcronym) continue;
      if (q === compact) score = Math.max(score, canonical || isId || isRecordAcronym || isHindiAcronym ? 1200 + compact.length : 900 + compact.length);
      else if ((canonical || isId || isRecordAcronym || isHindiAcronym) && q.includes(compact)) score = Math.max(score, 900 + compact.length);
      else if (wordCount >= 2 && q.includes(compact)) score = Math.max(score, 350 + compact.length);
    }
    if (score) hits.push({ record:r, score });
  }
  hits.sort((a,b)=>b.score-a.score);
  if (!hits.length) return null;
  if (hits.length > 1 && hits[0].score < hits[1].score * 1.2) return null;
  const r = hits[0].record;
  return { id:r.id || r.scheme_id, name:r.name || r.scheme_name || r.title, type:r._isService || r.record_type === 'Service' ? 'service' : 'scheme', confidence: Math.min(0.99, 0.75 + hits[0].score / 6000) };
}

function buildUnderstanding(question, records = [], context = {}) {
  const original = String(question ?? '');
  const q = normalize(original);
  const amountInfo = extractAmount(q);
  const age = extractAge(q);
  const experienceYears = extractExperienceYears(q);
  const name = extractName(q);
  const district = extractDistrict(q);
  const purpose = detectPurpose(q);
  const sector = detectSector(q);
  const profileView = isProfileView(q);
  const financingNeed = /\b(?:loan|credit|finance|funding|loan\s+chahiye|ऋण|लोन)\b/i.test(q);
  const profileUpdate = isProfileUpdate(q, { purpose, sector, financingNeed });
  const specificScheme = resolveSpecificScheme(q, records);
  const lower = q.toLowerCase();
  const asksWhich = /\b(?:which|what|kaunsi|kaun\s*si|best|suitable|recommend|suggest|mere\s+liye|for\s+me)\b|कौन\s+सी|कौनसी|मेरे\s+लिए|सुझाव/i.test(lower);
  const ageOnly = age != null && !experienceYears && !purpose && !sector && amountInfo.amount == null && !specificScheme && !profileView; 
  
  // अब यह 'कितनी', 'subsidy', 'मिलती', 'मिलेगी' या 'कितना' को दूर-दूर होने पर भी पकड़ लेगा
const explicitCalculation = /(?:calculate|calculation|compute|subsidy|anudaan|grant|kitna|kitni|कितना|कितनी|सब्सिडी|अनुदान).*?(?:मिल|मिलेगी|मिलेगा|chahiye|chahiye|loan|प्रोजेक्ट|project)/i.test(lower) || 
  /(?:कितनी|kitni|kitna|कितना).*?(?:subsidy|सब्सिडी|अनुदान|loan|लोन)/i.test(lower);

  //const explicitCalculation = /calculate|calculation|compute|how\s+much\s+subsidy|kitna\s+loan|kitni\s+subsidy|गणना|कितना\s+ऋण|कितनी\s+सब्सिडी|कितनी\s+सब्सिडी|सब्सिडी\s+मिलेगी/i.test(lower);
  const amountKind = financingNeed ? 'loan_need' : /project|investment|cost|परियोजना|निवेश/i.test(q) ? 'project_cost' : amountInfo.amount != null ? 'financial_amount' : null;
  const profileField = profileView ? (/\b(?:name|naam)\b|नाम/i.test(q) ? 'name' : /\b(?:age|umar|उम्र|आयु)\b/i.test(q) ? 'age' : /\b(?:district|jila|जिला)\b/i.test(q) ? 'district' : 'profile') : null;
  const effectiveProfileUpdate = profileUpdate && !ageOnly;
  const facts = {
    name: name || null,
    district: district || null,
    age: age,
    experienceYears,
    amount: amountInfo.amount,
    amountUnit: amountInfo.unit,
    amountKind,
    currency: amountInfo.currency,
    purpose,
    sector,
    specificScheme: specificScheme?.name || null,
    specificSchemeId: specificScheme?.id || null,
    financingNeed,
    profileView,
    profileUpdate: effectiveProfileUpdate,
    profileField,
    ageOnly,
    explicitCalculation,
    profileField
  };

  // Pull saved profile only as context, never as a replacement for facts in the text.
  const saved = context?.userProfile || {};
  const profile = {
    name: facts.name || saved.name || null,
    age: facts.age != null ? facts.age : (saved.age ?? null),
    district: facts.district || saved.district || null,
    category: saved.category || null
  };

  const intent = detectIntent(q, facts);
  // Additive semantic metadata for long/multi-intent questions. The existing
  // deterministic intent remains authoritative for runtime routing.
  const semanticIntents = detectIntents(q);
  const semanticPlan = makePlan(q, {
    entity_id: facts.specificSchemeId,
    scheme_name: facts.specificScheme,
    amount: facts.amount,
    age: facts.age,
    sector: facts.sector
  });
  const missing = [];
  if (intent === 'FINANCING_CLARIFICATION') missing.push('loan purpose / business objective');
  if (intent === 'RECOMMEND_SCHEME' && !facts.age && !facts.purpose && !facts.sector && !facts.financingNeed) missing.push('goal or scheme purpose');
  const confidenceBase = profileView || profileUpdate ? 0.99 : specificScheme ? 0.96 : (ageOnly ? 0.97 : (purpose || sector || amountInfo.amount != null ? 0.92 : 0.72));

  const signals = [];
  if (facts.name) signals.push('name detected');
  if (facts.age != null) signals.push(`age=${facts.age}`);
  if (experienceYears != null) signals.push(`experience_years=${experienceYears}`);
  if (facts.amount != null) signals.push(`amount=${facts.amount} lakh`);
  if (facts.amountKind) signals.push(`amount_kind=${facts.amountKind}`);
  if (purpose) signals.push(`purpose=${purpose}`);
  if (sector) signals.push(`sector=${sector}`);
  if (specificScheme) signals.push(`specific_scheme=${specificScheme.name}`);
  if (profileView) signals.push('profile question');
  if (ageOnly) signals.push('age-only recommendation/list');

  return {
    version: '1.0',
    question: q,
    intent,
    confidence: confidenceBase,
    entities: facts,
    profileContext: profile,
    missingInformation: missing,
    signals,
    mode: intent === 'FINANCING_CLARIFICATION' ? 'clarification_needed' : (intent === 'RECOMMEND_SCHEME' ? 'recommendation' : intent.toLowerCase()),
    explanation: explain(intent, facts, missing),
    semanticIntents,
    semanticPlan,
    multiIntent: semanticIntents.length > 1,
    source: 'deterministic'
  };
}

function explain(intent, facts, missing) {
  switch (intent) {
    case 'PROFILE_VIEW': return 'User is asking for previously saved profile information, not a scheme or knowledge-base concept.';
    case 'PROFILE_UPDATE': return 'User is providing profile information to save in the session.';
    case 'FINANCING_CLARIFICATION': return `User needs financing of approximately ₹${facts.amount} lakh but has not stated the financing purpose.`;
    case 'RECOMMEND_SCHEME': return facts.ageOnly ? `User wants schemes filtered by age ${facts.age}; no specific scheme or business purpose was named.` : 'User is asking for recommendations based on the stated goal, sector, amount and/or profile facts.';
    case 'CHECK_ELIGIBILITY': return `User is asking eligibility for the specifically named scheme ${facts.specificScheme}.`;
    case 'ASK_PROCESS': return `User wants application/process guidance for ${facts.specificScheme}.`;
    case 'ASK_PORTAL': return `User wants the official portal for ${facts.specificScheme}.`;
    case 'LIST_DOCUMENTS': return `User wants required documents for ${facts.specificScheme}.`;
    case 'INFO_GET': return `User wants information/details about ${facts.specificScheme}.`;
    case 'CALCULATE': return 'User is asking for a calculation using a numeric financial fact.';
    case 'CALCULATION_CLARIFICATION': return 'User supplied a numeric amount for a calculation but did not specify which scheme/rule should be used.';
    default: return missing.length ? `Intent is not specific enough yet; missing ${missing.join(', ')}.` : 'The system could not map the question to a more specific intent.';
  }
}

function extractJsonBlock(text) {
  const raw = String(text || '').trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(candidate.slice(start, end + 1)); } catch (_) { return null; }
}

async function enhanceWithAI(base, records, context = {}) {
  const provider = String(
    process.env.AI_PROVIDER ||
    (String(process.env.USE_LLAMA32 || '').toLowerCase() === 'true' ? 'llama32' :
      (String(process.env.USE_OLLAMA || '').toLowerCase() === 'true' ? 'ollama' : 'none'))
  ).toLowerCase();
  if (!['gemini','deepseek','groq','llama32','ollama','local'].includes(provider)) return base;

  const recordHints = (records || [])
    .slice(0, 60)
    .map(r => ({ id:r.id, name:r.name, name_hi:r.name_hi, keywords:r.keywords }))
    .filter(Boolean);

  const prompt = `You are a strict semantic parser for a government scheme assistant. Return JSON only.
Never invent a scheme. Interpret meaning, not keywords.

Question: ${base.question}
Known profile: ${JSON.stringify(base.profileContext)}
Known records: ${JSON.stringify(recordHints)}

Return:
intent, confidence, goal, age, experienceYears, amount, amountKind, sector,
occupation, specificSchemeId, specificSchemeName, scheme, profileView,
profileUpdate, missingInformation, explanation.

Valid intent values:
PROFILE_VIEW, PROFILE_UPDATE, RECOMMEND_SCHEME, CHECK_ELIGIBILITY,
ASK_PROCESS, ASK_PORTAL, LIST_DOCUMENTS, INFO_GET, CALCULATE,
CALCULATION_CLARIFICATION, COMPARE_SCHEMES, FINANCING_CLARIFICATION,
LOW_CONFIDENCE_CATEGORY_QUERY.

Never invent a scheme name or ID.
Age means personal age, not experience.
`;

  try {
    let parsed = null;

    if (provider === 'local' || provider === 'llama32') {
      parsed = await understandQuestionWithAI(base.question, records);
      if (parsed) parsed = { ...parsed, source: 'llama-3.2-3b' };
    } else if (provider === 'ollama') {
      const res = await fetch(
        `${process.env.OLLAMA_HOST || 'http://127.0.0.1'}:${process.env.OLLAMA_PORT || '11434'}/api/generate`,
        {
          method:'POST',
          headers:{'Content-Type':'application/json'},
          body:JSON.stringify({
            model:process.env.OLLAMA_MODEL || 'llama3.2:3b',
            prompt,
            stream:false,
            format:'json'
          })
        }
      );
      if (res.ok) {
        const d = await res.json();
        parsed = extractJsonBlock(d.response);
      }
    } else {
      const OpenAI = require('openai');
      let client;
      if (provider === 'deepseek') client = new OpenAI({
        apiKey:process.env.DEEPSEEK_API_KEY,
        baseURL:'https://api.deepseek.com/v1'
      });
      if (provider === 'groq') client = new OpenAI({
        apiKey:process.env.GROQ_API_KEY,
        baseURL:'https://api.groq.com/openai/v1'
      });

      if (client) {
        const model = provider === 'groq'
          ? (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile')
          : (process.env.DEEPSEEK_MODEL || 'deepseek-chat');

        const completion = await client.chat.completions.create({
          model,
          temperature:0,
          max_tokens:700,
          response_format:{type:'json_object'},
          messages:[{role:'user',content:prompt}]
        });
        parsed = extractJsonBlock(completion?.choices?.[0]?.message?.content);
      }
    }

    if (!parsed || typeof parsed !== 'object') return base;

    const numericAge =
      Number.isFinite(Number(parsed.age)) && Number(parsed.age) > 0 && Number(parsed.age) <= 120
        ? Number(parsed.age)
        : base.entities.age;

    const numericExp =
      Number.isFinite(Number(parsed.experienceYears)) &&
      Number(parsed.experienceYears) >= 0 &&
      Number(parsed.experienceYears) <= 80
        ? Number(parsed.experienceYears)
        : base.entities.experienceYears;

    const numericAmount =
      Number.isFinite(Number(parsed.amount)) && Number(parsed.amount) > 0
        ? Number(parsed.amount)
        : base.entities.amount;

    const aiSchemeText = parsed.specificSchemeName || parsed.scheme || null;
    const aiScheme =
      aiSchemeText
        ? resolveSpecificScheme(String(aiSchemeText), records)
        : null;

    const deterministicScheme = resolveSpecificScheme(base.question, records);
    const validScheme = deterministicScheme || aiScheme;

    const merged = {
      ...base,
      semanticIntents: base.semanticIntents,
      semanticPlan: base.semanticPlan,
      multiIntent: base.multiIntent,
      source: provider === 'local' ? 'deterministic+local-ai-advisory' : provider,
      ai: parsed
    };

    merged.entities = {
      ...base.entities,
      age: numericAge,
      experienceYears: numericExp,
      amount: numericAmount,
      amountKind: parsed.amountKind || base.entities.amountKind,
      purpose: parsed.goal || base.entities.purpose,
      sector: parsed.sector || base.entities.sector,
      specificScheme: validScheme ? validScheme.name : base.entities.specificScheme,
      specificSchemeId: validScheme ? validScheme.id : base.entities.specificSchemeId,
      profileView: base.entities.profileView,
      profileUpdate: base.entities.profileUpdate,
      ageOnly: base.entities.ageOnly ||
        /age[- ]only|scheme(?:s)? filtered by age/i.test(String(parsed.explanation || ''))
    };

    merged.intent = base.intent;
    merged.confidence = Math.max(
      base.confidence,
      Math.min(0.995, Number(parsed.confidence) || base.confidence)
    );
    merged.explanation = parsed.explanation || base.explanation;
    merged.missingInformation = Array.isArray(parsed.missingInformation)
      ? parsed.missingInformation
      : base.missingInformation;

    return merged;
  } catch (err) {
    return {...base, aiError: err.message};
  }
}

// ============================================================
// 🚀 Master understandQuestion (100% Original Code + 1.5s Fast Timeout & Correction Guard)
// ============================================================
async function understandQuestion(question, records = [], context = {}, options = {}) {
  const q = String(question || '').trim();

  // ⚡ SUPER-FAST BYPASS: छोटे सवालों के लिए बिना AI के सीधे डिटरमिनिस्टिक इंजन चलाएं
  const isSimpleQuery = q.length < 25 && !/(?:के\s+लिए|कितना|कितनी|subsidy|loan|लोन|प्रोजेक्ट)/i.test(q);
  const aiEnabled = aiAllowed({ understandingOnly: true });
  if (isSimpleQuery || !aiEnabled || options.useAI === false) {
    return buildUnderstanding(question, records, context);
  }

  // 1. Layer 1: Llama-3.2-3B AI Understanding (केवल बड़े/उलझे सवालों के लिए, 1.5s टाइमआउट के साथ)
  if (aiEnabled) {
    try {
      const aiPromise = understandQuestionWithAI(question, records);
      const timeoutPromise = new Promise((_, reject) => setTimeout(() => reject(new Error('AI Timeout')), Number(process.env.AI_UNDERSTANDING_TIMEOUT_MS || 1500)));
      
      const aiUnderstanding = await Promise.race([aiPromise, timeoutPromise]);
      
      if (aiUnderstanding && aiUnderstanding.intent && aiUnderstanding.intent !== 'UNKNOWN') {
        const base = buildUnderstanding(question, records, context);

        // Reconcile any AI entity hint back to the live JSON registry. The AI
        // layer is never allowed to create a scheme or hardcode an ID.
        let correctedIntent = aiUnderstanding.intent;
        let correctedSchemeId = aiUnderstanding.specificSchemeId || null;
        let correctedSchemeName = aiUnderstanding.schemeName || null;
        const registry = Array.isArray(records) ? records : [];
        let registryMatch = correctedSchemeId
          ? registry.find(r => String(r.id || r.scheme_id) === String(correctedSchemeId))
          : null;
        if (!registryMatch && correctedSchemeName) {
          const normName = normalize(correctedSchemeName).toLowerCase();
          const nameMatches = registry.filter(r => [r.name, r.name_hi, r.short_name].filter(Boolean).some(v => normalize(v).toLowerCase() === normName));
          if (nameMatches.length === 1) registryMatch = nameMatches[0];
        }
        if (registryMatch) {
          correctedSchemeId = registryMatch.id || registryMatch.scheme_id;
          correctedSchemeName = registryMatch.name || registryMatch.scheme_name || registryMatch.title;
        } else if (correctedSchemeId || correctedSchemeName) {
          correctedSchemeId = null;
          correctedSchemeName = null;
        }
        if (/(?:calculate|calculation|subsidy|anudaan|kitna|kitni|सब्सिडी|अनुदान)/i.test(qLower) && aiUnderstanding.amount) {
          correctedIntent = "CALCULATE";
        }

        return {
          ...base,
          intent: correctedIntent,
          confidence: aiUnderstanding.confidence || 0.98,
          calculationRequested: aiUnderstanding.calculationRequested ?? base.calculationRequested,
          entities: {
            ...base.енты || base.entities,
            amount: aiUnderstanding.amount ?? base.entities.amount,
            age: aiUnderstanding.age ?? base.entities.age,
            specificSchemeId: correctedSchemeId || base.entities.specificSchemeId,
            specificScheme: correctedSchemeName || base.entities.specificScheme
          },
          source: 'llama-3.2-3b'
        };
      }
    } catch (e) {
      console.warn("[QuestionUnderstanding] Fast-path timeout/bypass to deterministic engine:", e.message);
    }
  }

  // 2. 100% सुरक्षित और तेज़ डिटरमिनिस्टिक इंजन (Golden Engine Fallback & Full AI Enhancement)
  const base = buildUnderstanding(question, records, context);
  if (options.useAI === false) return base;
  return await enhanceWithAI(base, records, context);
}

module.exports = {
  understandQuestion,
  buildUnderstanding,
  normalize,
  cleanMojibake,
  extractAge,
  extractExperienceYears,
  extractAmount,
  extractName,
  extractDistrict,
  isProfileView,
  isProfileUpdate
};
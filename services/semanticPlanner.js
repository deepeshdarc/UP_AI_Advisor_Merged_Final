// Generic semantic planning layer. It extracts reusable query slots and a
// compatible execution plan without embedding scheme-specific business facts.
function normalize(text) {
  return String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function detectIntents(q) {
  const text = normalize(q);
  const segments = text.split(/\b(?:and|aur|also|plus|saath|साथ|और)\b/i).map(x => x.trim()).filter(Boolean);
  const intents = [];
  const classifySegment = (segment) => {
    const out = [];
    const add = (name, re) => { if (re.test(segment) && !out.includes(name)) out.push(name); };
    add('COMPARE_SCHEMES', /\b(?:vs|v\/s|versus|compare|comparison|difference|which is better)\b|तुलना|अंतर|बनाम|कौन बेहतर/i);
    add('ASK_PROCESS', /\b(?:process|procedure|apply|application|registration|how to|kaise)\b|प्रक्रिया|आवेदन|पंजीकरण|कैसे/i);
    add('ASK_PORTAL', /\b(?:portal|official portal|website|url)\b|पोर्टल|वेबसाइट/i);
    add('LIST_DOCUMENTS', /\b(?:documents?|papers?|required proof)\b|दस्तावेज|कागजात|प्रमाणपत्र/i);
    add('CHECK_ELIGIBILITY', /\b(?:eligible|eligibility|qualify|who can|age limit)\b|पात्र|पात्रता|कौन पात्र|आयु|उम्र/i);
    add('CALCULATE', /\b(?:calculate|calculation|compute|subsidy|subcidy|subsid|grant|loan amount|funding|contribution|kitna|kitni|paisa|amount|assistance)\b|गणना|सब्सिडी|अनुदान|कितना|कितनी|पैसा|राशि/i);
    add('ASK_INTEREST', /\b(?:interest rate|rate of interest|interest)(?!\s+(?:exemption|waiver|subsidy))\b|ब्याज(?:\s+दर)?/i);
    add('RECOMMEND_SCHEME', /\b(?:recommend|suggest|best|suitable|mere liye|which scheme)\b|मेरे लिए|सुझाव|सबसे अच्छी योजना|कौन सी योजना/i);
    add('INFO_GET', /\b(?:what is|what are|meaning|define|definition|full form|expansion|details|information|about|benefit|benefits|fayda|fayde|kya hai|kya he|kya h)\b|क्या है|पूरा नाम|पूर्ण रूप|मतलब|अर्थ|जानकारी|लाभ|फायदे/i);
    // A calculation-preparation phrase such as "how to calculate subsidy"
    // is calculation guidance, not an unrelated application process.
    if (out.includes('CALCULATE') && /\b(?:how\s+to\s+calculate|calculate|calculation)\b|गणना/i.test(segment)) {
      const i = out.indexOf('ASK_PROCESS');
      if (i >= 0) out.splice(i, 1);
    }
    // Explicit operation requests are more specific than generic information
    // wording such as "kya hai/he". Keep the semantic plan focused on the
    // requested field/process instead of creating a false multi-intent.
    if (out.some(x => ['ASK_PROCESS','ASK_PORTAL','LIST_DOCUMENTS','CHECK_ELIGIBILITY','COMPARE_SCHEMES'].includes(x)) && !/\b(?:what is|what are|meaning|define|definition|about|benefit|benefits|fayda|fayde)\b/i.test(segment)) {
      const i = out.indexOf('INFO_GET'); if (i >= 0) out.splice(i,1);
    }
    // A pure portal request does not also mean process. Keep both only when
    // the user explicitly asks for application/process steps as well.
    if (out.includes('ASK_PORTAL') && !/\b(?:process|procedure|apply|application|kaise)\b|प्रक्रिया|आवेदन|कैसे/i.test(segment)) {
      const i = out.indexOf('ASK_PROCESS'); if (i >= 0) out.splice(i,1);
    }
    return out;
  };
  for (const segment of segments) {
    for (const intent of classifySegment(segment)) if (!intents.includes(intent)) intents.push(intent);
  }
  return intents;
}

function extractSlots(question, entities = {}) {
  const q = normalize(question);
  return {
    entity: entities.entity_id || null,
    entity_name: entities.scheme_name || null,
    amount: entities.amount ?? entities.project_cost ?? null,
    unit: entities.amount_unit || null,
    age: entities.age ?? null,
    district: entities.location || entities.user_district_to_set || null,
    user_category: entities.user_category || null,
    sector: entities.sector || null,
    business_stage: /\b(?:start|starting|new|naya|nayi|shuru|begin|startup)\b|शुरू|नया व्यवसाय/i.test(q) ? 'new' : null,
    objective: /\b(?:start|launch|expand|modernize|business|loan|subsidy|training)\b|व्यवसाय|शुरू|विस्तार/i.test(q) ? q : null,
    requested_output: /\b(?:subsidy|grant|loan|interest|documents?|portal|process|benefit|eligibility)\b|सब्सिडी|अनुदान|ऋण|ब्याज|दस्तावेज|पोर्टल|प्रक्रिया|लाभ|पात्रता/i.exec(q)?.[0] || null
  };
}

function buildPlan(question, entities = {}) {
  const intents = detectIntents(normalize(question));
  // INFO + CALCULATE is a common compatible pair. Preserve order from the query
  // semantics, but use a stable priority for execution dependencies.
  const priority = ['INFO_GET','CHECK_ELIGIBILITY','CALCULATE','ASK_INTEREST','LIST_DOCUMENTS','ASK_PORTAL','ASK_PROCESS'];
  const compatible = intents.filter(x => priority.includes(x));
  return compatible.sort((a,b) => priority.indexOf(a)-priority.indexOf(b));
}

function makePlan(question, entities = {}) {
  const slots = extractSlots(question, entities);
  const plan = buildPlan(question, entities);
  return { slots, intents: plan, multiIntent: plan.length > 1 };
}

module.exports = { makePlan, extractSlots, detectIntents };

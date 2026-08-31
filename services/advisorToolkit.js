'use strict';

/**
 * Deterministic Applicant Copilot toolkit.
 *
 * Business facts MUST come from the canonical scheme/service records passed in.
 * This module only extracts user-provided signals, ranks records and builds
 * action-oriented views. It never invents eligibility, subsidy or GO facts.
 */

const STOP = new Set([
  'mujhe','mere','mera','meri','main','mein','hai','hain','he','ka','ki','ke','ko','se','par','aur',
  'please','plz','batao','bataye','bataiye','chahiye','want','need','the','for','with','from','this','that',
  'scheme','yojana','yojna','yojnaa','business','project','amount','budget','loan','lone','finance','funding',
  'lakh','lakhs','crore','crores','rupees','rs','rupaye','rupiya','apply','application','how','what','which',
  'kaha','kahaan','kahan','kaise','kaisa','kaunsi','konsi','koi','wala','wali','wale','dena','lene','liya'
]);

const NUM_WORDS = { one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10 };

function norm(v){
  return String(v ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
}

function flattenText(v){
  if (Array.isArray(v)) return v.map(flattenText).join(' ');
  if (v && typeof v === 'object') return Object.values(v).map(flattenText).join(' ');
  return String(v ?? '');
}

function parseNumber(value){
  const s = norm(value).replace(/,/g,'');
  const m = s.match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)/i);
  if (m) return Number(m[1]);
  return NUM_WORDS[s] || null;
}

function parseMoney(text){
  const q = norm(text).replace(/,/g,'');
  const re = /(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(crore|crores|cr|करोड़|lakh|lakhs|lac|लाख|k|thousand)?/gi;
  let best = null;
  for (const m of q.matchAll(re)) {
    const n = Number(m[1]);
    if (!Number.isFinite(n)) continue;
    const u = norm(m[2] || '');
    let rupees = n;
    if (/crore|cr|करोड़/.test(u)) rupees *= 1e7;
    else if (/lakh|lac|लाख/.test(u)) rupees *= 1e5;
    else if (/k|thousand/.test(u)) rupees *= 1e3;
    // Ignore ages/years and tiny conversational numbers.
    if (rupees >= 10000) best = Math.max(best || 0, rupees);
  }
  return best;
}

function parseAge(text){
  const q = norm(text);
  const m = q.match(/(?:age|umar|umr|years old|years|saal|वर्ष|उम्र|आयु)\s*[:=-]?\s*(\d{1,3})|\b(\d{1,3})\s*(?:years?\s*old|saal|वर्ष)\b/iu);
  const age = m ? Number(m[1] || m[2]) : null;
  return Number.isInteger(age) && age >= 0 && age <= 120 ? age : null;
}

function firstMatch(q, patterns){
  for (const [value, re] of patterns) if (re.test(q)) return value;
  return null;
}

function parseApplicantProfile(question, existing = {}){
  const q = norm(question);
  const profile = { ...existing };
  const age = parseAge(question); if (age != null) profile.age = age;
  const amount = parseMoney(question); if (amount != null) profile.requested_amount_rupees = amount;

  const district = firstMatch(q, [
    ['Varanasi', /varanasi|banaras|kashi|वाराणसी|बनारस|काशी/i],
    ['Jaunpur', /jaunpur|jaun pur|जौनपुर/i],
    ['Ghazipur', /ghazipur|gazipur|गाजीपुर|गाज़ीपुर/i],
    ['Chandauli', /chandauli|चंदौली/i]
  ]); if (district) profile.district = district;

  const category = firstMatch(q, [
    ['SC', /\bsc\b|scheduled caste|अनुसूचित जाति/i],
    ['ST', /\bst\b|scheduled tribe|अनुसूचित जनजाति/i],
    ['OBC', /\bobc\b|other backward|अन्य पिछड़ा|पिछड़ा वर्ग/i],
    ['Women', /women|woman|female|mahila|महिला/i],
    ['Minority', /minority|अल्पसंख्यक/i],
    ['PwD', /pwd|person with disability|divyang|दिव्यांग/i],
    ['General', /\bgeneral\b|सामान्य वर्ग/i]
  ]); if (category) profile.category = category;

  const businessType = firstMatch(q, [
    ['existing', /existing business|already running|running business|मौजूदा|चल रहा व्यवसाय|पुराना व्यवसाय/i],
    ['new', /new business|startup|start(?:ing)?(?:\s+business)?|shuru|shuruat|naya business|नया व्यवसाय|शुरू करना/i]
  ]); if (businessType) profile.business_type = businessType;

  const sector = firstMatch(q, [
    ['textile', /textile|garment|handloom|powerloom|silk|saree|वस्त्र|कपड़ा|हथकरघा|पावरलूम|रेशम|साड़ी/i],
    ['food', /food|processing|pickle|achar|bakery|मसाला|खाद्य|प्रसंस्करण/i],
    ['manufacturing', /manufacturing|factory|production|manufacture|विनिर्माण|उत्पादन|फैक्ट्री/i],
    ['service', /service|consultancy|repair|सेवा|परामर्श|मरम्मत/i],
    ['handicraft', /handicraft|craft|artisan|शिल्प|हस्तशिल्प|कारीगर/i],
    ['export', /export|niryat|निर्यात/i]
  ]); if (sector) profile.sector = sector;

  if (/\budyam\b|udyam registration|उद्यम पंजीकरण/i.test(q)) profile.udyam = true;
  if (/no udyam|without udyam|बिना उद्यम/i.test(q)) profile.udyam = false;
  if (/trained|training|skill certificate|प्रशिक्षण|कौशल प्रमाणपत्र/i.test(q)) profile.training_completed = true;
  if (/no training|not trained|प्रशिक्षण नहीं/i.test(q)) profile.training_completed = false;
  if (/already received subsidy|subsidy already|पहले सब्सिडी|पहले अनुदान/i.test(q)) profile.previous_subsidy = true;
  if (/no previous subsidy|पहले कोई सब्सिडी नहीं|subsidy नहीं ली/i.test(q)) profile.previous_subsidy = false;

  return profile;
}

function moneyInLakh(rupees){ return Number.isFinite(rupees) ? rupees / 1e5 : null; }

function maxLimitRupees(record){
  if (Number.isFinite(Number(record?.max_limit_value)) && Number(record.max_limit_value)>0) return Number(record.max_limit_value);
  const all = flattenText(record?.max_limit || record?.loan_amount || record?.funding_amount);
  const m = all.match(/(\d+(?:\.\d+)?)\s*(lakh|lac|crore|cr|करोड़|लाख)/i);
  if (!m) return null;
  const n = Number(m[1]);
  return /crore|cr|करोड़/i.test(m[2]) ? n*1e7 : n*1e5;
}

function explicitAgeStatus(record, age){
  if (!Number.isFinite(Number(age))) return {status:'unknown'};
  const rule = record?.eligibility_profile?.age_rule;
  if (!rule || rule.type !== 'explicit') return {status:'unknown'};
  const min = rule.min == null ? null : Number(rule.min);
  const max = rule.max == null ? null : Number(rule.max);
  if (min != null && age < min) return {status:'not_eligible', reason:`age below minimum ${min}`};
  if (max != null && age > max) return {status:'not_eligible', reason:`age above maximum ${max}`};
  return {status:'eligible'};
}

function recordText(record){
  return norm([
    record?.name,record?.name_hi,record?.description,record?.description_hi,record?.objective,
    record?.objective_why,record?.benefits,record?.benefits_hi,record?.eligibility,record?.eligibility_hi,
    record?.keywords,record?.synonyms,record?.colloquial_searches,record?.hinglish_queries,
    record?.activities_covered,record?.target_beneficiaries,record?.sector,record?.category,record?.category_hi
  ].map(flattenText).join(' '));
}

function meaningfulTokens(text){
  return norm(text).split(/[^a-z0-9\u0900-\u097f]+/i).filter(x=>x.length>=4 && !STOP.has(x));
}

function scoreRecord(record, profile, question){
  const text = recordText(record);
  let score = 0;
  const reasons=[];

  const ageStatus = explicitAgeStatus(record, profile.age);
  if (ageStatus.status === 'not_eligible') return {score:-Infinity, status:'not_eligible', reasons:[ageStatus.reason]};
  if (ageStatus.status === 'eligible'){ score += 35; reasons.push(`उम्र ${profile.age} वर्ष दर्ज आयु-मानदंड में आती है`); }

  const amount = profile.requested_amount_rupees;
  const max = maxLimitRupees(record);
  if (amount != null && max != null){
    const loanFit=requestedLoanCompatibility(record,amount);
    if (loanFit.status==='fits'){ score += 28; reasons.push(`मांगी गई राशि प्रकाशित सीमा/लागू चरण में फिट होती है`); }
    else if (loanFit.status==='gap'){ score -= 35; reasons.push(`मांगी गई राशि उपलब्ध दर्ज चरण-सीमा के बीच में है`); }
    else { score -= 30; reasons.push(`मांगी गई राशि प्रकाशित सीमा से अधिक है`); }
  }

  if (profile.district && (/district|district-specific|odop|स्थानीय|जनपद|जिला/.test(text))) { score += 4; reasons.push(`जिला संदर्भ से मेल`); }
  // ODOP-specific schemes must not outrank generic finance schemes merely
  // because a district was mentioned. Require an explicit ODOP/product cue.
  const qNorm = norm(question);
  const odopRecord = /odop|one district one product|जनपद का विशिष्ट उत्पाद|वन जिला एक उत्पाद|ओडीओपी/.test(text);
  const odopCue = /odop|one district one product|odop product|ओडीओपी|वन जिला एक उत्पाद|जनपद का विशिष्ट उत्पाद/.test(qNorm);
  if (odopRecord && !odopCue) score -= 28;
  if (profile.business_type === 'new' && /new enterprise|startup|self employment|new unit|नई|नया|स्वरोजगार|उद्यम स्थापना/.test(text)){ score += 10; reasons.push('नए व्यवसाय/स्वरोजगार से संबंधित'); }
  if (profile.business_type === 'existing' && /existing|expansion|upgrade|moderni|मौजूदा|विस्तार|उन्नयन|आधुनिकीकरण/.test(text)){ score += 10; reasons.push('मौजूदा व्यवसाय/विस्तार से संबंधित'); }
  if (profile.sector){
    const sectorSignals = {
      textile:['textile','garment','handloom','powerloom','silk','saree','वस्त्र','कपड़ा','हथकरघा','रेशम','साड़ी'],
      food:['food','processing','pickle','bakery','खाद्य','प्रसंस्करण','अचार'],
      manufacturing:['manufacturing','factory','production','विनिर्माण','उत्पादन'],
      service:['service','consultancy','repair','सेवा','परामर्श'],
      handicraft:['handicraft','craft','artisan','शिल्प','हस्तशिल्प','कारीगर'],
      export:['export','niryat','निर्यात']
    };
    const hits=(sectorSignals[profile.sector]||[]).filter(t=>text.includes(t));
    if (hits.length){ score += 22; reasons.push(`क्षेत्र (${profile.sector}) के संकेत मिले`); }
  }
  if (profile.category){
    const c=norm(profile.category);
    const catSignals = c==='sc'?['sc','scheduled caste','अनुसूचित जाति']:c==='st'?['st','scheduled tribe','अनुसूचित जनजाति']:c==='obc'?['obc','backward','अन्य पिछड़ा']:c==='women'?['women','woman','महिला']:c==='minority'?['minority','अल्पसंख्यक']:c==='pwd'?['pwd','divyang','दिव्यांग']:['general','सामान्य'];
    if(catSignals.some(s=>text.includes(s))){ score += 8; reasons.push('आवेदक श्रेणी से संबंधित प्रावधान का संकेत'); }
  }

  const tokens=meaningfulTokens(question);
  let lexical=0;
  for(const t of tokens){ if(text.includes(t)) lexical += 1; }
  score += Math.min(18, lexical*2);

  const financial = /loan|credit|finance|funding|subsidy|grant|assistance|लोन|ऋण|वित्त|सब्सिडी|अनुदान|सहायता/i.test(question);
  const collective = /cluster|cfc|spv|common facility|mse-cdp|क्लस्टर|सीएफसी|एसपीवी|कॉमन फैसिलिटी|समूह/.test(text);
  const collectiveCue = /cluster|cfc|spv|common facility|mse-cdp|क्लस्टर|सीएफसी|एसपीवी|कॉमन फैसिलिटी|समूह/.test(question);
  if(financial && collective && !collectiveCue && record?.eligibility_profile?.applicant_scope && !['individual','mixed','business'].includes(record.eligibility_profile.applicant_scope)) return {score:-Infinity,status:'not_direct_individual_support',reasons:['यह सामूहिक/क्लस्टर स्तर का समर्थन है']};
  if(financial && collective && !collectiveCue && /cluster development|common facility|mse-cdp|cfc|spv|क्लस्टर|कॉमन फैसिलिटी|सीएफसी|एसपीवी/i.test(text)) return {score:-Infinity,status:'not_direct_individual_support',reasons:['यह सामान्य व्यक्तिगत ऋण प्रश्न के लिए प्रत्यक्ष विकल्प नहीं है']};
  if(financial){
    if(record?.calculation || record?.loan_amount || record?.funding_amount || /loan|credit|finance|funding|subsidy|grant|assistance|लोन|ऋण|सब्सिडी|अनुदान|सहायता/.test(text)) { score += 15; reasons.push('वित्तीय सहायता संबंधी structured information उपलब्ध'); }
    else score -= 10;
  }

  const action = /apply|application|kaise|kaha|kahaan|portal|दस्तावेज|आवेदन|प्रक्रिया|कहां|कहाँ/i.test(question);
  if(action && (record?.application_process?.length || record?.application_portal || record?.official_portal)){ score += 6; }

  return {score,status:'possible',reasons:reasons.slice(0,5)};
}

function explicitSchemeRecord(question, schemes){
  const q=norm(question);
  const knownAliases = {
    'CREDIT-001':['cm-yuva','cmyuva','mukhyamantri yuva udyami'],
    'CREDIT-002':['mysy','mukhyamantri yuva swarozgar','swarozgar'],
    'CREDIT-003':['odop margin money','margin money scheme','odop loan'],
    'CREDIT-004':['pmegp','prime minister employment generation'],
    'CREDIT-005':['mudra','pmmy'],
    'CAP-001':['vssy','vishwakarma shram samman'],
    'CAP-002':['odop training','odop toolkit'],
    'INFRA-003':['odop cfc','cfc','common facility centre','common facility center'],
    'MKT-003':['mda','marketing development assistance']
  };
  return schemes.find(r=>{
    const names=[r.name,r.name_hi,r.short_name,r.scheme_code,...(r.keywords||[]),...(r.colloquial_searches||[]),...(knownAliases[r.id]||[])].filter(Boolean).map(norm);
    return names.some(n=>n.length>=3 && (q===n || q.includes(n)));
  }) || null;
}

function requestedLoanCompatibility(record, rupees){
  if(rupees==null) return {status:'unknown'};
  const calc=record?.calculation;
  const rules=Array.isArray(calc?.rules)?calc.rules:[];
  const caps=[];
  const mins=[];
  for(const rule of rules){
    const vars=rule?.variables||{};
    if(vars.max_loan_lakh!=null && Number.isFinite(Number(vars.max_loan_lakh))) caps.push(Number(vars.max_loan_lakh)*1e5);
    if(vars.min_loan_lakh!=null && Number.isFinite(Number(vars.min_loan_lakh))) mins.push(Number(vars.min_loan_lakh)*1e5);
  }
  if(!caps.length && maxLimitRupees(record)!=null) return rupees<=maxLimitRupees(record)?{status:'fits'}:{status:'exceeds'};
  if(caps.some(c=>rupees<=c)){
    // CM-YUVA and similar phased rules can have an explicit lower threshold
    // in a later phase; do not call a mid-gap request eligible unless a rule
    // actually covers it.
    const phaseGap = mins.length && rupees < Math.min(...mins) && Math.max(...caps) > rupees;
    if(phaseGap && /phase|चरण/.test(norm(flattenText(record?.benefits||record?.benefits_hi||record?.calculation)))) return {status:'gap'};
    return {status:'fits'};
  }
  return {status:'exceeds'};
}

function recommendSchemes(question, records, existingProfile={}, limit=6){
  const schemes=(records||[]).filter(r=>r && r.record_type !== 'Service' && !r._isService);
  const profile=parseApplicantProfile(question,existingProfile);
  const explicit=explicitSchemeRecord(question,schemes);
  if(explicit){
    const age=explicitAgeStatus(explicit,profile.age);
    if(age.status==='not_eligible') return {profile,recommendations:[] ,explicit_scheme_ineligible:{id:explicit.id,name:explicit.name,reason:age.reason||'age criterion'}};
  }
  const ranked=schemes.map(r=>{
    const fit=scoreRecord(r,profile,question);
    let finalScore=fit.score;
    if(explicit && String(r.id)===String(explicit.id)) finalScore+=100;
    if(profile.requested_amount_rupees!=null){
      const lf=requestedLoanCompatibility(r,profile.requested_amount_rupees);
      if(lf.status==='fits') finalScore+=8;
      if(lf.status==='gap') finalScore-=18;
    }
    return {record:r,fit,score:finalScore};
  }).filter(x=>Number.isFinite(x.score)).sort((a,b)=>b.score-a.score || String(a.record.id).localeCompare(String(b.record.id)));
  const results=ranked.slice(0,Math.max(1,Math.min(Number(limit)||6,10))).map((x,i)=>({
    rank:i+1,id:x.record.id,name:x.record.name,name_hi:x.record.name_hi,score:x.score,
    reasons:x.fit.reasons, age_status:explicitAgeStatus(x.record,profile.age).status,
    maximum_rupees:maxLimitRupees(x.record),source_url:x.record.source_url||x.record.official_portal||x.record.application_portal||null,
    go_link:x.record.go_link||null
  }));
  return {profile,recommendations:results};
}

function requiredDocuments(record){
  const docs=Array.isArray(record?.required_documents) ? record.required_documents : [];
  return docs.map((d,i)=>{
    if(typeof d==='string') return {id:`DOC-${i+1}`,name:d,status:'unknown'};
    return {id:d.id||`DOC-${i+1}`,name:d.name||d.label||String(d.document||''),mandatory:d.mandatory !== false,status:'unknown',note:d.note||null};
  }).filter(x=>x.name);
}

function buildReadiness(record, profile){
  const missing=[];
  const checks=[];
  const age=explicitAgeStatus(record,profile.age);
  if(profile.age!=null){ checks.push({key:'age',label_hi:'आयु',status:age.status,detail:age.reason||null}); if(age.status==='not_eligible') missing.push('Age criterion'); }
  else checks.push({key:'age',label_hi:'आयु',status:'missing_input',detail:'उम्र बताइए'});
  if(profile.district) checks.push({key:'district',label_hi:'जिला',status:'provided',detail:profile.district});
  else checks.push({key:'district',label_hi:'जिला',status:'missing_input',detail:'जिला बताइए'});

  if(record?.application_portal || record?.official_portal || record?.source_url) checks.push({key:'source',label_hi:'आधिकारिक स्रोत',status:'verified_path'});
  else checks.push({key:'source',label_hi:'आधिकारिक स्रोत',status:'missing'});

  const docs=requiredDocuments(record);
  if(docs.length) checks.push({key:'documents',label_hi:'दस्तावेज',status:'available',detail:`${docs.length} structured items`});
  else checks.push({key:'documents',label_hi:'दस्तावेज',status:'not_structured',detail:'आधिकारिक दस्तावेज सूची से पुष्टि आवश्यक'});

  const steps=Array.isArray(record?.application_process)?record.application_process:[];
  if(steps.length) checks.push({key:'process',label_hi:'आवेदन प्रक्रिया',status:'available',detail:steps.length});
  else checks.push({key:'process',label_hi:'आवेदन प्रक्रिया',status:'needs_source_check'});

  let positive=0, total=checks.length;
  for(const c of checks){ if(['eligible','provided','verified_path','available'].includes(c.status)) positive++; }
  if(missing.length) positive=Math.max(0,positive-missing.length);
  const score=Math.round((positive/Math.max(total,1))*100);
  return {readiness_score:score,checks,missing,documents:docs,process:steps,source:{url:record?.source_url||record?.official_portal||record?.application_portal||null,go_url:record?.go_link||null,verified_on:record?.last_updated||null}};
}

function evidenceForRecord(record){
  const sourceUrl=record?.source_url||record?.official_portal||record?.application_portal||null;
  const docUrl=record?.go_link||null;
  const evidence=[];
  if(sourceUrl) evidence.push({type:'official_source',url:sourceUrl,verified_on:record?.last_updated||null});
  if(docUrl && docUrl!==sourceUrl) evidence.push({type:'official_document_or_go',url:docUrl,verified_on:record?.last_updated||null});
  if(record?.process_source_url) evidence.push({type:'process_source',url:record.process_source_url,verified_on:record.process_verified_on||null});
  return {record_id:record?.id||null,scheme_name:record?.name||null,evidence,confidence:evidence.length?'source_linked':'not_verified',source_verification_note:record?.source_verification_note||record?.verification_note||null};
}

function buildActionPlan(question, records, services, existingProfile={}){
  const {profile,recommendations}=recommendSchemes(question,records,existingProfile,5);
  const selected = recommendations[0] ? records.find(r=>String(r.id)===String(recommendations[0].id)) : null;
  const readiness = selected ? buildReadiness(selected,profile) : null;
  const dicDirectory=(services||[]).find(s=>s?.service_subtype==='district_directory');
  const district = profile.district ? (dicDirectory?.districts||[]).find(d=>norm(d.name)===norm(profile.district)||norm(d.name_hi)===norm(profile.district)) : null;
  const dic = district?.dic || null;
  const evidence = selected ? evidenceForRecord(selected) : null;
  const actions=[];
  if(!profile.district) actions.push('पहले अपना जिला बताइए।');
  if(profile.age==null) actions.push('उम्र बताइए ताकि स्पष्ट age-rule वाले विकल्पों की जाँच हो सके।');
  if(!selected) actions.push('व्यवसाय/सहायता की जरूरत थोड़ी स्पष्ट करें।');
  else {
    actions.push(`${selected.name_hi||selected.name} की पात्रता और लागू शर्तें आधिकारिक स्रोत से मिलाएँ।`);
    if(readiness?.documents?.length) actions.push('दस्तावेजों की सूची तैयार करें और missing items पूरा करें।');
    if(readiness?.process?.length) actions.push('आवेदन प्रक्रिया के अगले चरण को पूरा करें।');
    if(dic) actions.push(`${district.name_hi||district.name} DIC से स्थानीय मार्गदर्शन/सत्यापन की पुष्टि करें।`);
  }
  return {profile,recommendations,selected_scheme:selected?{id:selected.id,name:selected.name,name_hi:selected.name_hi}:null,readiness,dic,evidence,next_actions:actions.slice(0,6),generated_by:'deterministic-advisor-toolkit'};
}

function toolkitIntent(question){
  const q=norm(question);
  return {
    profile:/my profile|meri profile|मेरी प्रोफ़ाइल|profile bata|profile dikha/i.test(q),
    action:/action plan|complete plan|application plan|पूरा प्लान|कार्य योजना|मेरी तैयारी/i.test(q),
    evidence:/evidence|official source|official document|official pdf|government order|go link|source link|स्रोत|आधिकारिक स्रोत|शासनादेश|जीओ|सरकारी आदेश|पीडीएफ/i.test(q),
    readiness:/eligibility check|readiness|application ready|eligibility|पात्रता जांच|पात्रता check|तैयारी जांच/i.test(q),
    dic:/\bdic\b|district industries|district industry|district industries centre|जिला उद्योग|उद्योग केंद्र|उद्योग केन्द्र|dic office|dic kaha|dic kahan|किससे मिलें|किससे मिले|कहां जाएं|कहाँ जाएं|apply office/i.test(q)
  };
}

function formatRecommendationReply(bundle, lang='hi'){
  const lines=(bundle.recommendations||[]).slice(0,5).map((x,i)=>`${i+1}. **${lang==='hi'?(x.name_hi||x.name):x.name}**${x.reasons?.length?` — ${x.reasons.slice(0,2).join('; ')}`:''}`);
  return lang==='hi'
    ? `आपकी दी गई जानकारी के आधार पर ये विकल्प पहले जाँचने योग्य हैं:

${lines.join('\n')}\n\n⚠️ अंतिम पात्रता संबंधित योजना के आधिकारिक नियमों और दस्तावेज़ों से पुष्टि होगी।`
    : `Based on the information you provided, these options should be checked first:

${lines.join('\n')}\n\n⚠️ Final eligibility must be confirmed against the scheme's official rules and documents.`;
}

function handleAdvisorToolkitQuery(question, records, services, context={}, lang='hi'){
  const intent=toolkitIntent(question);
  if(!Object.values(intent).some(Boolean)) return null;
  const schemes=(records||[]).filter(r=>r && r.record_type!=='Service' && !r._isService);
  const serviceList=(services||[]).filter(r=>r && (r.record_type==='Service'||r._isService));
  const existingProfile=context?.context?.userProfile||context?.userProfile||{};
  const profile=parseApplicantProfile(question,existingProfile);

  if(intent.dic){
    const district = profile.district || (context?.context?.district || context?.district || null);
    if(!district){
      return {reply:lang==='hi'?'कृपया अपना जिला बताइए—जैसे Varanasi, Jaunpur, Ghazipur या Chandauli—ताकि मैं संबंधित DIC कार्यालय का verified पता/फोन/Maps link बता सकूँ।':'Please tell me your district so I can show the verified DIC address, phone and map link.',mode:'advisor_dic_missing_district',toolkit:true};
    }
    const dicDirectory=(serviceList||[]).find(s=>s?.service_subtype==='district_directory');
    const d=(dicDirectory?.districts||[]).find(x=>norm(x.name)===norm(district)||norm(x.name_hi)===norm(district));
    if(!d?.dic){
      return {reply:lang==='hi'?`मुझे ${district} के लिए verified DIC directory record नहीं मिला। कृपया विभागीय source से address/phone की पुष्टि करें।`:`I could not find a verified DIC directory record for ${district}. Please confirm the address/phone with the department.`,mode:'advisor_dic_not_found',toolkit:true};
    }
    const dic=d.dic;
    const source=dic.source_url?`
🔗 **स्रोत:** ${dic.source_url}`:'';
    const map=dic.gmaps_link?`
🗺️ **Maps:** ${dic.gmaps_link}`:'';
    return {reply:lang==='hi'?`### ${d.name_hi||d.name} — DIC / जिला उद्योग कार्यालय

🏢 **कार्यालय:** ${dic.office_name||'District Industries Centre'}
📍 **पता:** ${dic.address||'उपलब्ध नहीं'}
📞 **फोन:** ${dic.phone||'उपलब्ध नहीं'}
✉️ **ईमेल:** ${dic.email||'उपलब्ध नहीं'}${map}${source}

⚠️ यात्रा से पहले फोन/official source से current desk/अधिकारी की पुष्टि करें।`:`### ${d.name} — DIC / District Industries Office

🏢 **Office:** ${dic.office_name||'District Industries Centre'}
📍 **Address:** ${dic.address||'Not available'}
📞 **Phone:** ${dic.phone||'Not available'}
✉️ **Email:** ${dic.email||'Not available'}${map}${source}

Please confirm the current desk/officer before visiting.`,mode:'advisor_dic_info',toolkit:true,district:d.name,dic};
  }

  if(intent.evidence){
    const activeId=context?.context?.activeEntity?.id||context?.activeEntity?.id;
    const explicit=schemes.find(r=>String(r.id)===String(activeId));
    const nameWords=meaningfulTokens(question);
    const candidate=explicit || schemes.find(r=>nameWords.some(t=>recordText(r).includes(t)));
    if(!candidate){
      return {reply:lang==='hi'?'कृपया पहले योजना का नाम बताइए या किसी योजना के उत्तर पर “official source/GO” पूछिए।':'Please name the scheme, or ask for the official source/GO after viewing a scheme.',mode:'advisor_evidence_missing_scheme',toolkit:true};
    }
    const evidence=evidenceForRecord(candidate);
    const links=evidence.evidence.map(e=>`- ${e.type==='official_document_or_go'?'📄 GO/Document':'🔗 Official source'}: ${e.url}`).join('\n');
    return {reply:lang==='hi'?`### ${candidate.name_hi||candidate.name} — प्रमाण/स्रोत\n${links||'- कोई verified link उपलब्ध नहीं'}\n\n${evidence.source_verification_note?`ℹ️ ${evidence.source_verification_note}`:''}`:`### ${candidate.name} — Evidence\n${links||'- No verified link available'}\n\n${evidence.source_verification_note||''}`,mode:'advisor_evidence',toolkit:true,scheme:candidate,evidence};
  }

  if(intent.readiness){
    const activeId=context?.context?.activeEntity?.id||context?.activeEntity?.id;
    const selected=schemes.find(r=>String(r.id)===String(activeId)) || explicitSchemeRecord(question,schemes);
    if(!selected){
      const bundle=recommendSchemes(question,schemes,profile,5);
      return {reply:`${formatRecommendationReply(bundle,lang)}\n\n${lang==='hi'?'किसी एक योजना का नाम/active scheme बताइए; तब मैं उसी की eligibility/readiness checklist निकाल दूँगा।':'Name/select one scheme and I will generate its eligibility/readiness checklist.'}`,mode:'advisor_readiness_missing_scheme',toolkit:true,recommendations:bundle.recommendations,updatedContext:{userProfile:{...existingProfile,...profile}}};
    }
    const readiness=buildReadiness(selected,profile);
    const missing=(readiness.missing||[]).length?`\n\n❌ **Missing / verify:**\n${readiness.missing.map(x=>`- ${x}`).join('\n')}`:'';
    return {reply:lang==='hi'?`### ${selected.name_hi||selected.name} — Eligibility / Application Readiness\n\n**Readiness:** ${readiness.readiness_score}%\n${readiness.eligibility_note||''}\n\n${(readiness.documents||[]).length?'📄 **Documents:**\n'+readiness.documents.map(x=>`- ${x.name}${x.mandatory===false?' (conditional)':''}`).join('\n'):'📄 उपलब्ध structured document list नहीं है।'}${missing}\n\n⚠️ अंतिम पात्रता official rules/documents से confirm करें।`:`### ${selected.name} — Eligibility / Application Readiness\n\n**Readiness:** ${readiness.readiness_score}%\n${readiness.eligibility_note||''}\n\n${(readiness.documents||[]).length?'📄 **Documents:**\n'+readiness.documents.map(x=>`- ${x.name}${x.mandatory===false?' (conditional)':''}`).join('\n'):'📄 No structured document list is available.'}${missing}\n\nPlease confirm final eligibility against official rules/documents.`,mode:'advisor_readiness',toolkit:true,scheme:selected,readiness,updatedContext:{userProfile:{...existingProfile,...profile}}};
  }

  const bundle= intent.action ? buildActionPlan(question,schemes,serviceList,profile)
    : recommendSchemes(question,schemes,profile,6);
  if(intent.action){
    const rec=formatRecommendationReply(bundle,lang);
    const r=bundle.readiness;
    const readinessLine=r?`\n\n**Readiness:** ${r.readiness_score}%` : '';
    const dicLine=bundle.dic?`\n\n🏢 **DIC:** ${bundle.dic.office_name}\n📍 ${bundle.dic.address}\n📞 ${bundle.dic.phone||'उपलब्ध नहीं'}\n🗺️ ${bundle.dic.gmaps_link||''}`:'';
    return {reply:`${rec}${readinessLine}${dicLine}\n\n**अगले कदम:**\n${(bundle.next_actions||[]).map(x=>`- ${x}`).join('\n')}`,mode:'advisor_action_plan',toolkit:true,actionPlan:bundle,updatedContext:{userProfile:{...existingProfile,...profile}}};
  }
  const profileLines=Object.entries(profile).map(([k,v])=>`- ${k.replace(/_/g,' ')}: **${v}**`).join('\n') || '- अभी कोई profile field दर्ज नहीं है।';
  return {reply: intent.profile ? `${formatRecommendationReply(bundle,lang)}\n\n**आपकी प्रोफ़ाइल:**\n${profileLines}` : formatRecommendationReply(bundle,lang),mode:'advisor_profile',toolkit:true,recommendations:bundle.recommendations,updatedContext:{userProfile:{...existingProfile,...profile}}};
}

module.exports={parseApplicantProfile,recommendSchemes,buildReadiness,evidenceForRecord,buildActionPlan,maxLimitRupees,handleAdvisorToolkitQuery};

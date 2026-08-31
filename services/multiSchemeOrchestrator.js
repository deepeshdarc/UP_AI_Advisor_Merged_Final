const { parseQuery } = require('./queryParser');
const { detectIntents } = require('./semanticPlanner');
const { handleCalculation } = require('./calculator');
const { checkEligibility } = require('./eligibilityChecker');
const { buildDetailedSchemeResponse, buildRequestedFieldResponse } = require('./responseBuilders');
const { searchAndFilterSchemes } = require('./search');
const { getProcessDefinition } = require('./processTemplateService');

function normalizeText(value) {
  return String(value || '').toLowerCase().normalize('NFKC').replace(/[^a-z0-9\u0900-\u097f\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function recordId(r) { return String(r?.id || r?.scheme_id || '').trim(); }
function recordName(r) { return String(r?.name || r?.scheme_name || r?.title || '').trim(); }
function isSchemeRecord(r) { return Boolean(r) && !(r._isService || r.record_type === 'Service'); }
function schemeAliases(record) {
  const values = [record?.name, record?.name_hi, record?.short_name, ...(Array.isArray(record?.typo_variants) ? record.typo_variants : [])];
  return [...new Set(values.map(v => String(v || '').trim()).filter(v => {
    if (v.length < 4) return false;
    if (/\s/.test(v)) return true;
    if (/-|\//.test(v)) return true;
    if (/^[A-Z0-9]{3,}$/.test(v)) return true;
    return false;
  }))].sort((a,b)=>b.length-a.length);
}
function containsWholePhrase(qNorm, phraseNorm) {
  if (!qNorm || !phraseNorm) return false;
  return (` ${qNorm} `).includes(` ${phraseNorm} `);
}
function mentionedSchemes(question, records) {
  const qNorm = normalizeText(question); const schemeRecords = records.filter(isSchemeRecord); const matches = [];
  for (const record of schemeRecords) {
    for (const alias of schemeAliases(record)) {
      const aNorm = normalizeText(alias);
      if (aNorm.length < 4 || !containsWholePhrase(qNorm, aNorm)) continue;
      matches.push({ id: recordId(record), record, aliasNorm: aNorm, aliasRaw: alias });
    }
  }
  // A shared one-word family label such as ODOP must not turn every member of
  // that family into an explicitly named scheme. Only aliases that identify a
  // single registry record are eligible for explicit multi-scheme execution.
  const aliasIds = new Map();
  for (const m of matches) {
    if (!aliasIds.has(m.aliasNorm)) aliasIds.set(m.aliasNorm, new Set());
    aliasIds.get(m.aliasNorm).add(m.id);
  }
  const found = new Map();
  for (const m of matches) {
    const ids = aliasIds.get(m.aliasNorm);
    if (ids && ids.size > 1) continue;
    const prev = found.get(m.id);
    if (!prev || m.aliasNorm.length > prev.matchedAlias.length) found.set(m.id, { record: m.record, matchedAlias: m.aliasNorm });
  }
  return [...found.values()];
}
function hasComparisonLanguage(question) {
  return /\b(?:vs|v\/s|versus|compare|comparison|difference|fark|antar|better|which is better)\b|तुलना|अंतर|फर्क|बनाम|कौन\s+बेहतर/i.test(String(question || ''));
}
function inferRequestedIntents(question) {
  const intents = detectIntents(question); const out = new Set(intents); const q = String(question || '');
  if (/\b(?:eligib|qualif|who can)\b|पात्र|पात्रता|आयु|उम्र/i.test(q)) out.add('CHECK_ELIGIBILITY');
  if (/\b(?:subsidy|subcidy|margin money|grant|funding|loan|bank loan|assistance|contribution|kitna|kitni|amount)\b|सब्सिडी|मार्जिन|ऋण|लोन|अनुदान|सहायता|कितना|कितनी|राशि/i.test(q)) out.add('CALCULATE');
  if (/\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाणपत्र/i.test(q)) out.add('LIST_DOCUMENTS');
  if (/\b(?:apply|application|process|procedure|how to)\b|आवेदन|प्रक्रिया|कैसे/i.test(q)) out.add('ASK_PROCESS');
  if (/\b(?:portal|website|url)\b|पोर्टल|वेबसाइट/i.test(q)) out.add('ASK_PORTAL');
  if (/\b(?:benefit|benefits|fayda|fayde|objective|details|information)\b|लाभ|फायदा|उद्देश्य|जानकारी/i.test(q)) out.add('INFO_GET');
  return [...out];
}
function removeOtherSchemeMentions(question, currentRecord, allRecords) {
  let result = String(question || ''); const currentId = recordId(currentRecord);
  for (const record of allRecords.filter(r => isSchemeRecord(r) && recordId(r) !== currentId)) {
    for (const alias of schemeAliases(record)) {
      result = result.replace(new RegExp(alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    }
  }
  return `${recordName(currentRecord)}: ${result}`.replace(/\s+/g, ' ').trim();
}

function getRecordSearchText(r) {
  return normalizeText([
    r.name,r.name_hi,r.category,r.category_hi,r.description,r.description_hi,r.objective_why,r.objective,
    r.keywords,r.colloquial_searches,r.hinglish_queries,r.activities_covered,r.benefits,r.benefits_hi,r.max_limit
  ].flat().filter(Boolean).join(' '));
}
function amountFromQuestion(q) {
  const text = normalizeText(q).replace(/,/g,'');
  const m = text.match(/(?:rs|rupees)?\s*(\d+(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs)?/i);
  if (!m) return null;
  const n=Number(m[1]); if(!Number.isFinite(n)) return null;
  const u=(m[2]||'').toLowerCase(); return u==='crore'||u==='cr' ? n*100 : u ? n : n;
}

function maxLimitLakh(record) {
  const rawVal = Number(record?.max_limit_value);
  if (Number.isFinite(rawVal) && rawVal > 0) return rawVal / 100000;
  const text = String(record?.max_limit || '');
  const nums = [...text.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(crore|cr|lakh|lac|lakhs)?/ig)];
  if (!nums.length) return null;
  const last = nums[nums.length - 1];
  const n = Number(String(last[1]).replace(/,/g,''));
  if (!Number.isFinite(n)) return null;
  const u = String(last[2] || '').toLowerCase();
  if (u === 'crore' || u === 'cr') return n * 100;
  if (u) return n;
  // Bare numeric limits in scheme data are usually rupee-denominated.
  return n >= 100000 ? n / 100000 : n;
}

function pickTrackCandidates(question, records) {
  const amount = amountFromQuestion(question);
  const trackDefs = [
    {key:'loan', cue:/\b(?:loan|credit|funding|finance|financing|bank loan|ऋण|लोन|वित्त|फंडिंग|पैसा)\b/i, score:r=>{
      if(!isSchemeRecord(r)) return -Infinity; const t=getRecordSearchText(r); let s=0;
      const cat=normalizeText(r.category);
      if(/credit assistance|credit|loan|funding|finance/i.test(cat)) s+=18; else return -Infinity;
      if(/\bloan\b|\bcredit\b|\bfunding\b|\bfinance\b|ऋण|लोन|वित्त|फंडिंग/i.test(t)) s+=8;
      if(amount!=null){ const maxL=maxLimitLakh(r); if(maxL==null){ s+=0; } else if(maxL>=amount) s+=8; else s-=20; }
      return s;
    }},
    {key:'cfc', cue:/\b(?:cfc|common facility|cluster)\b/i, score:r=>{
      if(!isSchemeRecord(r)) return -Infinity; const t=getRecordSearchText(r); let s=0;
      if(/\bcfc\b/.test(t)) s+=18; if(/common facility|cluster/.test(t)) s+=9; if(/infrastructure/.test(t)) s+=2; return s;
    }},
    {key:'export', cue:/\b(?:export|exporting|niryat|निर्यात)\b/i, score:r=>{
      if(!isSchemeRecord(r)) return -Infinity; const t=getRecordSearchText(r); let s=0;
      if(/\bexport\b|निर्यात/.test(t)) s+=10; if(/marketing/.test(normalizeText(r.category))) s+=4; if(/infrastructure/.test(normalizeText(r.category))) s+=3;
      if(/award|पुरस्कार/.test(t)) s-=8; return s;
    }}
  ];
  return trackDefs.flatMap(def=>{
    if(!def.cue.test(String(question||''))) return [];
    let candidates=records.filter(isSchemeRecord).map(record=>({record,score:def.score(record)})).filter(x=>Number.isFinite(x.score)&&x.score>0).sort((a,b)=>b.score-a.score).slice(0,6);
    // A financing need above every documented financing ceiling is safer to report as uncovered than to recommend an obviously undersized scheme.
    if(def.key==='loan' && amount!=null){
      const fit=candidates.filter(x=>{
        const maxL=maxLimitLakh(x.record);
        if(maxL==null) return true;
        return maxL >= amount;
      });
      candidates=fit;
    }
    return [{key:def.key,candidates:candidates.slice(0,2)}];
  });
}

function processReply(raw, lang) {
  const def=getProcessDefinition(raw,lang); const steps=Array.isArray(def.steps)?def.steps.filter(Boolean):[];
  if(!steps.length) return null;
  const title=recordName(raw); const body=steps.map((x,i)=>`${i+1}. ${x}`).join('\n');
  return lang==='hi'?`**${title}** की प्रक्रिया:\n\n${body}`:`Process for **${title}**:\n\n${body}`;
}
async function executeSchemeIntents(record, question, lang, context, intents) {
  const focusedQuestion = removeOtherSchemeMentions(question, record, context.allSchemes || []);
  let parsed = await parseQuery(focusedQuestion, context.allSchemes || [], context.context || {});
  parsed = annotateProjectVsLoanSemantics(focusedQuestion, parsed);
  parsed.entities = {...(parsed.entities||{}), entity_id: recordId(record), scheme_name: recordName(record), record_type:'scheme'};
  const local = {...context, activeScheme:record, context:{...(context.context||{}),activeEntity:{type:'scheme',id:recordId(record)},pendingClarification:null}};
  const parts=[];
  for(const intent of intents){
    if(intent==='CHECK_ELIGIBILITY'){
      const r=await checkEligibility(parsed, record._raw||record, lang); if(r?.reply) parts.push(r.reply);
    } else if(intent==='CALCULATE'){
      const r=await handleCalculation(parsed, lang, local); if(r?.reply) parts.push(r.reply);
    } else if(intent==='LIST_DOCUMENTS'){
      const docs=record.required_documents||record.documents_required||record.documents;
      if(Array.isArray(docs)&&docs.length) parts.push(lang==='hi'?`**दस्तावेज़:**\n${docs.map(x=>`• ${x}`).join('\n')}`:`**Documents:**\n${docs.map(x=>`• ${x}`).join('\n')}`);
      else parts.push(lang==='hi'?'**दस्तावेज़:** वर्तमान रिकॉर्ड में निर्दिष्ट नहीं।':'**Documents:** Not specified in the current record.');
    } else if(intent==='ASK_PROCESS'){ const r=processReply(record,lang); if(r) parts.push(r); }
    else if(intent==='ASK_PORTAL'){ const r=buildRequestedFieldResponse(record,'official portal',lang); if(r?.reply) parts.push(r.reply); }
    else if(intent==='INFO_GET'){ const r=buildDetailedSchemeResponse(record,lang); if(r?.reply) parts.push(r.reply); }
  }
  return {parts, parsed};
}
function buildMultiSchemeMatrix(results, intents, lang) {
  const labels = {
    CHECK_ELIGIBILITY: lang === 'hi' ? 'पात्रता' : 'Eligibility',
    CALCULATE: lang === 'hi' ? 'वित्तीय गणना' : 'Financial calculation',
    LIST_DOCUMENTS: lang === 'hi' ? 'दस्तावेज़' : 'Documents',
    ASK_PROCESS: lang === 'hi' ? 'प्रक्रिया' : 'Process',
    ASK_PORTAL: lang === 'hi' ? 'पोर्टल' : 'Portal',
    INFO_GET: lang === 'hi' ? 'जानकारी' : 'Information'
  };
  const rows = results.map(x => {
    const cells = intents.map(intent => `${labels[intent] || intent}: ✅`).join(' | ');
    return `| ${recordName(x.record)} | ${cells} |`;
  });
  if (!rows.length) return '';
  const heading = lang === 'hi'
    ? '### मांगी गई जानकारी का सार'
    : '### Requested-information summary';
  const header = lang === 'hi'
    ? `| योजना | ${intents.map(i => labels[i] || i).join(' | ')} |`
    : `| Scheme | ${intents.map(i => labels[i] || i).join(' | ')} |`;
  const divider = `| ${lang === 'hi' ? '---' : '---'} | ${intents.map(() => '---').join(' | ')} |`;
  // A matrix is followed by the registry-grounded detailed sections. This makes
  // the response easier to scan without replacing any existing factual output.
  return `${heading}\n\n${header}\n${divider}\n${rows.join('\n')}`;
}

function annotateProjectVsLoanSemantics(question, parsed) {
  const q = String(question || '');
  const projectCostCue = /\b(?:project\s+(?:cost|investment|amount)|investment|budget|project)\b|परियोजना\s*लागत|निवेश|बजट/i.test(q);
  const loanRequestCue = /\b(?:loan(?:\s+amount)?|bank\s+loan|funding(?:\s+required)?|how much loan|loan chahiye|loan lena|kitna loan)\b|\bloan\b|लोन|ऋण|कितना\s+लोन|लोन\s+चाहिए/i.test(q);
  const amount = require('../utils/helpers').extractAmount?.(q);
  const entities = {...(parsed?.entities || {})};
  if (amount != null && projectCostCue && entities.project_cost == null && entities.loan_amount == null) {
    // "₹20 lakh project investment" is a project-cost fact, not a claim that
    // ₹20 lakh of bank finance is requested. The requested-loan intent, when
    // separately asked, is still handled by each scheme's own calculation rule.
    entities.project_cost = amount;
    entities.projectCostSource = 'project_or_investment_phrase';
  }
  if (amount != null && !projectCostCue && loanRequestCue && entities.loan_amount == null) {
    entities.loan_amount = amount;
    entities.loanAmountSource = 'explicit_loan_phrase';
  }
  return {...parsed, entities};
}

async function executeExplicitMultiScheme(question, lang, context, records, mentioned) {
  const intents=inferRequestedIntents(question); const results=[];
  for(const item of mentioned){
    const out=await executeSchemeIntents(item.record,question,lang,context,intents);
    if(out.parts.length) results.push({record:item.record,parts:out.parts,parsed:annotateProjectVsLoanSemantics(question,out.parsed)});
  }
  if(results.length<2) return null;
  const matrix = buildMultiSchemeMatrix(results, intents, lang);
  const intro = lang === 'hi'
    ? `आपने **${results.length} योजनाओं** के बारे में जानकारी मांगी है। प्रत्येक योजना को उसके अपने सत्यापित नियमों के अनुसार अलग-अलग देखा गया है।`
    : `You asked about **${results.length} schemes**. Each scheme is evaluated separately using its own verified rules.`;
  const reply = [intro, matrix, ...results.map(x=>`## ${recordName(x.record)}\n\n${x.parts.join('\n\n')}`)]
    .filter(Boolean).join('\n\n---\n\n');
  return {reply,mode:'multi_scheme',multiScheme:true,schemes:results.map(x=>x.record),schemeResults:results.map(x=>({schemeId:recordId(x.record),intents,projectCostSource:x.parsed?.entities?.projectCostSource||null,loanAmountSource:x.parsed?.entities?.loanAmountSource||null})),score:100};
}
function compactSchemeSummary(record,lang){
  const desc=lang==='hi'?(record.description_hi||record.description):(record.description||record.description_hi); const benefits=lang==='hi'?record.benefits_hi:record.benefits; const bl=Array.isArray(benefits)?benefits.slice(0,4):benefits?[benefits]:[];
  return [`### ${recordName(record)}`,desc?`**मुख्य जानकारी:** ${desc}`:'',record.max_limit?`**अधिकतम सीमा:** ${record.max_limit}`:'',bl.length?`**मुख्य लाभ:**\n${bl.map(x=>`- ${x}`).join('\n')}`:'',record.official_portal?`**Official portal:** ${record.official_portal}`:''].filter(Boolean).join('\n\n');
}
function buildTrackAnswer(question,lang,roles){
  if(!roles.length) return null; const labels={loan:'वित्त/लोन',cfc:'CFC/क्लस्टर',export:'निर्यात'}; const sections=[];
  for(const role of roles){ if(!role.candidates.length){ sections.push(`## ${labels[role.key]}\n\nवर्तमान verified registry में इस आवश्यकता और बताए गए project size के लिए स्पष्ट रूप से उपयुक्त financing scheme नहीं मिली। उपलब्ध scheme limits/eligibility की जाँच के बिना किसी योजना को इस राशि के लिए उपयुक्त मानना सुरक्षित नहीं होगा।`); continue; } sections.push(`## ${labels[role.key]}\n\n${role.candidates.map(x=>compactSchemeSummary(x.record,lang)).join('\n\n---\n\n')}`); }
  const ordered=['loan','cfc','export'].filter(k=>roles.some(r=>r.key===k));
  const seq=ordered.length?`## सुझाया गया क्रम\n\n${ordered.map((k,i)=>`${i+1}. **${labels[k]}**`).join('\n')}\n\nयह क्रम आपके प्रश्न में बताए गए उद्देश्य/क्रम के आधार पर practical guidance है; इसे किसी योजना की अनिवार्य सरकारी प्रक्रिया न समझें।`:'';
  return {reply:sections.join('\n\n---\n\n')+(seq?`\n\n---\n\n${seq}`:''),mode:'recommendation',multiTrack:true,schemes:roles.flatMap(r=>r.candidates.map(x=>x.record)).filter((r,i,a)=>a.findIndex(y=>recordId(y)===recordId(r))===i),score:92};
}
async function orchestrateMultiScheme(question,lang,context){
  if(hasComparisonLanguage(question)) return null; const records=(context.allSchemes||[]).filter(Boolean); if(!records.length) return null;
  const mentioned=mentionedSchemes(question,records);
  if(mentioned.length>=2) return executeExplicitMultiScheme(question,lang,context,records,mentioned);
  const roles=pickTrackCandidates(question,records); const multiTrack=roles.length>=2 && /\b(?:relevant|benefit|benefits|sequence|order|kram|pehle|baad|which schemes|kaun.*scheme)\b|प्रासंगिक|लाभ|क्रम|पहले|बाद में|योजना/i.test(String(question||''));
  if(multiTrack && mentioned.length===0) return buildTrackAnswer(question,lang,roles);
  return null;
}
module.exports={orchestrateMultiScheme,mentionedSchemes,pickTrackCandidates,inferRequestedIntents,annotateProjectVsLoanSemantics};

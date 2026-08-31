// Strict data-only concept/record resolver.
// All factual content comes from schemes.json/services.json via schemeData.
const { getSchemes, getServices } = require('./schemeData');

function normalize(text = '') {
  return String(text).toLowerCase().normalize('NFKC')
    .replace(/[?!.:,;]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function stripQuestion(text) {
  return normalize(text)
    .replace(/\b(?:what is|what are|meaning of|define|definition of|kya hai|kya he|kya hota hai|kya hota|ka matlab kya hai|ka matlab|about|meaning)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim();
}

function levenshtein(a,b){
  const prev=Array.from({length:b.length+1},(_,i)=>i);
  for(let i=1;i<=a.length;i++){
    let diag=prev[0]; prev[0]=i;
    for(let j=1;j<=b.length;j++){
      const above=prev[j], cost=a[i-1]===b[j-1]?0:1;
      prev[j]=Math.min(prev[j]+1,prev[j-1]+1,diag+cost); diag=above;
    }
  }
  return prev[b.length];
}

function searchRecord(question, records) {
  const q = normalize(question);
  const stripped = stripQuestion(question);
  const qTokens = stripped.split(/\s+/).filter(Boolean);
  const isDefinitionQuery = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+matlab|what\s+does)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(q);
  const candidates = [];
  for (const r of records || []) {
    const primary = [r.id,r.name,r.name_hi,r.short_name, ...(r.service_subtype === 'concept_definition' ? (r.keywords || []) : [])].filter(Boolean).map(normalize);
    let score = -Infinity;
    const isConcept = r?.service_subtype === 'concept_definition';
    for (const field of primary) {
      if (!field || field.length < 3) continue;
      if (stripped === field) score = Math.max(score,10000+field.length);
      else if (stripped.includes(field)) score = Math.max(score,7000+field.length);
      else if (q.includes(field)) score = Math.max(score,5000+field.length);

      // Concept records must not be selected from a single shared/generic word.
      // For example, `special` in a question about an OBC benefit must not make
      // the SPV concept win merely because its full phrase contains "special".
      // Concepts are therefore fuzzy-matched only when at least one full
      // identity phrase/alias is present in the user text.
      if (isConcept) continue;

      const ft=field.split(/\s+/).filter(Boolean);
      let matched=0;
      for(const qt of qTokens){
        let best=0;
        for(const word of ft){const mx=Math.max(qt.length,word.length); if(mx<4) continue; best=Math.max(best,1-levenshtein(qt,word)/mx);}
        if(best>=0.78) matched++;
      }
      if(qTokens.length && matched>=Math.max(1,qTokens.length-1)) score=Math.max(score,4500+field.length);
    }
    if(Number.isFinite(score)) candidates.push({r,score});
  }
  candidates.sort((a,b)=>b.score-a.score);
  if (isDefinitionQuery) {
    const definitions = candidates.filter(x => x.r?.service_subtype === 'concept_definition');
    if (definitions.length) candidates.splice(0, candidates.length, ...definitions);
  }
  if(!candidates.length) return null;
  if(candidates.length>1 && candidates[0].score < candidates[1].score*1.10) return null;
  return candidates[0].r;
}

function answerFromRecord(raw, lang='hi') {
  const name = lang === 'hi' ? (raw.name_hi || raw.name) : (raw.name || raw.name_hi);
  const description = lang === 'hi' ? (raw.description_hi || raw.description) : (raw.description || raw.description_hi);
  const objective = lang === 'hi' ? (raw.objective_hi || raw.objective) : (raw.objective || raw.objective_hi);
  const benefits = lang === 'hi' ? (raw.benefits_hi || raw.benefits) : (raw.benefits || raw.benefits_hi);
  const eligibility = lang === 'hi' ? (raw.eligibility_hi || raw.eligibility) : (raw.eligibility || raw.eligibility_hi);
  const parts=[];
  if(description) parts.push(`**${lang==='hi'?'विवरण':'Description'}:** ${Array.isArray(description)?description.join(' • '):description}`);
  if(objective) parts.push(`**${lang==='hi'?'उद्देश्य':'Objective'}:** ${Array.isArray(objective)?objective.join(' • '):objective}`);
  if(benefits) parts.push(`**${lang==='hi'?'लाभ':'Benefits'}:** ${Array.isArray(benefits)?benefits.join(' • '):benefits}`);
  if(eligibility) parts.push(`**${lang==='hi'?'पात्रता':'Eligibility'}:** ${Array.isArray(eligibility)?eligibility.join(' • '):eligibility}`);
  if(!parts.length) return null;
  return `### ${name}\n\n${parts.join('\n\n')}`;
}

async function handleConcept(question,lang='hi'){
  const [schemes,services]=await Promise.all([getSchemes(),getServices()]);
  const record=searchRecord(question,[...schemes,...services]);
  if(!record) return null;
  const reply=answerFromRecord(record,lang);
  if(!reply) return null;
  return {reply,mode:'concept',score:95,scheme:record};
}
async function handleConceptDefinition(question,activeScheme,lang='hi'){ return handleConcept(question,lang); }
module.exports={handleConcept,handleConceptDefinition,searchRecord};

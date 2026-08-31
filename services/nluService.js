// Optional generic NLU adapter. Business identities/facts are supplied at runtime
// by schemes.json and services.json; this module intentionally contains no scheme names or facts.
const NLU_SYSTEM_PROMPT = `
You are a multilingual intent/entity classifier for a government MSME/ODOP advisor.
Users may write Hindi, English or Hinglish.
Return JSON only: {"intent": string, "entities": object}.
Valid intents: find_scheme, get_scheme_details, compare_schemes, check_eligibility, calculate,
list_documents, ask_process, ask_financials, define_concept, get_guidance, chit_chat, unknown.
Extract only what the user actually states: scheme_name, service_name, amount, category,
location, age, business_type, industry, profession, document_name, concept.
Do not invent a scheme/service name or any business fact; entity identity must be resolved against
runtime records supplied separately by the application.
`;
function parseOllamaResponse(text){try{const a=String(text||'').indexOf('{'),b=String(text||'').lastIndexOf('}');return a>=0&&b>a?JSON.parse(String(text).slice(a,b+1)):null;}catch{return null;}}
module.exports={NLU_SYSTEM_PROMPT,parseOllamaResponse};

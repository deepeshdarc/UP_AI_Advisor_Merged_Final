// Generic ambiguity handler. Candidate identities are supplied by runtime records.
function handleAmbiguousQuery(question, lang='en', context={}) {
  const candidates = context?.entities?.ambiguous_candidates || context?.ambiguous_candidates || [];
  if (!candidates.length) return null;
  const names = candidates.slice(0,6).join(', ');
  return { reply: lang==='hi' ? `आप किस योजना या सेवा के बारे में जानना चाहते हैं? आपके प्रश्न से कई रिकॉर्ड मेल खा रहे हैं: ${names}। कृपया नाम स्पष्ट करें।` : `Which scheme or service are you referring to? Multiple records matched: ${names}. Please specify the name.`, mode:'clarification_needed', score:80 };
}
module.exports={handleAmbiguousQuery};

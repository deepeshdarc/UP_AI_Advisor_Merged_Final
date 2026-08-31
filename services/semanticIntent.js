const norm=v=>String(v??'').toLowerCase().normalize('NFKC').replace(/\s+/g,' ').trim();
const PAT={
 RECOMMEND_SCHEME:[/recommend|suggest|best|suitable|which scheme|which plan|mere liye|kaunsi yojana|kaunsi scheme|मेरे लिए|कौन सी योजना|सुझाव|सबसे अच्छी/i],
 CHECK_ELIGIBILITY:[/eligible|eligibility|qualify|who can|can i apply|age limit|pātra|patar|patrata|पात्र|पात्रता|कौन पात्र|उम्र सीमा|आयु सीमा/i],
 LIST_DOCUMENTS:[/document|documents|papers|required proof|दस्तावेज|कागजात|प्रमाणपत्र/i],
 ASK_PROCESS:[/how to apply|application|process|procedure|registration|apply|how to get|kaise lein|kaise milega|kaise mile|कैसे आवेदन|कैसे लें|कैसे मिलेगा|कैसे मिले|कहाँ आवेदन|आवेदन|प्रक्रिया|पंजीकरण/i],
 ASK_PORTAL:[/\b(?:portal|official portal|website|url)\b|पोर्टल|वेबसाइट/i],
 CALCULATE:[/calculate|calculation|compute|how much|amount|subsidy|grant|loan amount|funding|contribution|share|percentage|rate|कितना|कितनी|गणना|सब्सिडी|अनुदान|ऋण|फंडिंग|योगदान|हिस्सा|प्रतिशत|राशि/i],
 COMPARE_SCHEMES:[/\b(?:vs|v\/s|versus|compare|comparison|difference)\b|तुलना|अंतर|बनाम|के बीच/i],
 DEFINE_CONCEPT:[/what is|what are|full form|expansion|meaning|define|definition|purpose|objective|what does|kya hai|kya he|kya hota hai|kya hota|kya milega|ka matlab|क्या है|क्या होता है|क्या है इसका|मतलब|अर्थ|उद्देश्य|क्या मिलेगा|पूरा नाम|पूर्ण रूप/i],
 INFO_GET:[/details?|information|info|overview|about|benefit|benefits|लाभ|फायदे|जानकारी|विवरण|बारे में/i]
};
function classify(q,entities={}){
 let scores={};for(const [k,rs] of Object.entries(PAT)) scores[k]=rs.reduce((n,r)=>n+(r.test(q)?1:0),0);
 if(entities.amount!=null) scores.CALCULATE+=1.5;
 if(entities.age!=null) scores.RECOMMEND_SCHEME+=.5;
 if(entities.scheme_candidates?.length>=2 && PAT.COMPARE_SCHEMES[0].test(q)) scores.COMPARE_SCHEMES+=2;
 const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]); const top=ranked[0]||['UNKNOWN',0], second=ranked[1]?.[1]||0;
 return {intent:top[1]>0?top[0]:'UNKNOWN',confidence:top[1]?Math.min(.99,.5+top[1]*.1+(top[1]-second)*.08):0,scores};
}
module.exports={semanticClassify:classify,normalize:norm};

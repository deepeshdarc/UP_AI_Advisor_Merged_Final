const assert = require('assert');
const { getSchemes, getServices } = require('../services/schemeData');
const { buildUnderstanding } = require('../services/questionUnderstanding');
(async()=>{
 const records=[...(await getSchemes()),...(await getServices())];
 const q='मैं वाराणसी में leather footwear cluster के लिए लगभग ₹10 करोड़ का CFC बनाना चाहता हूँ। मेरी SPV एक Section 8 company है। मुझे बताइए कि MSE-CDP के तहत यह project eligible है या नहीं, Central और State Government से कितनी सहायता मिल सकती है, SPV को कितना पैसा लगाना पड़ेगा, funding कितनी installments में मिल सकती है, और आवेदन की प्रक्रिया क्या होगी?';
 const r=buildUnderstanding(q,records,{});
 assert.strictEqual(r.multiIntent,true); assert.ok(r.semanticIntents.length>=2); assert.ok(r.semanticPlan);
 console.log('✅ Long-question understanding characterization: 1/1 PASS');
})().catch(e=>{console.error(e.stack);process.exit(1)});

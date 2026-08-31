'use strict';
function norm(v){return String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();}
function findResourceService(services=[]){return services.map(x=>x?._raw||x).find(x=>x?.record_type==='Service'&&x?.service_subtype==='official_resources')||null;}
function looksLikeResourceQuery(q){
 const s=norm(q);
 // Do not treat the word 'policy' by itself as a document request. A query
 // such as 'Textile Policy me subsidy?' is a factual/calculation question,
 // not a request for the policy PDF. Document routing is activated by an
 // explicit document/GO/order/link cue.
 return /\b(?:go|g\.o\.|government order|shasanadesh|order|notification|circular|document|pdf|official link|official document|guideline|sop|policy document)\b|दिशानिर्देश|शासनादेश|जी\.ओ|गो|आदेश|परिपत्र|दस्तावेज|पीडीएफ|आधिकारिक लिंक|एसओपी/i.test(s);
}
function handleOfficialResourceQuery(question,services=[],lang='hi'){
 const r=findResourceService(services); if(!r||!looksLikeResourceQuery(question)) return null;
 const q=norm(question);
 const catalog=r.policy_catalog||[];
 const matches=catalog.filter(x=>[x.name,...(x.aliases||[])].some(v=>{const a=norm(v); return a && q.includes(a);}));
 if(matches.length===1){const x=matches[0];return {mode:'official_resource',score:99,service:r,resource:x,source:x.document_url,grounded:true,reply:lang==='hi'?`📄 **${x.name}**\n\n**आधिकारिक दस्तावेज़:** ${x.document_url}\n\nयह दस्तावेज़ UP MSME 1-Connect के आधिकारिक policy/document catalogue से सत्यापित है। यदि आपको GO number, date या किसी खास page/धारा की जानकारी चाहिए, वही detail पूछ सकते हैं।`:`📄 **${x.name}**\n\n**Official document:** ${x.document_url}\n\nThis document is verified from the official UP MSME 1-Connect policy/document catalogue. Ask for the GO number, date, or a specific page/section when needed.`};}
 if(matches.length>1){return {mode:'official_resource_candidates',score:94,service:r,candidates:matches.slice(0,8),reply:lang==='hi'?`आपके प्रश्न में कई आधिकारिक policy/document matches हैं। कृपया इनमें से सही policy चुनें:\n\n${matches.slice(0,8).map((x,i)=>`${i+1}. **${x.name}**`).join('\n')}`:`Several official policy/document matches were found. Please choose one:\n\n${matches.slice(0,8).map((x,i)=>`${i+1}. **${x.name}**`).join('\n')}`};}
 // Resource hub request: answer with verified hubs, not arbitrary web results.
 const hubs=(r.official_hubs||[]).slice(0,12);
 const list=hubs.map(x=>`• **${x.name}** — ${x.url}`).join('\n');
 return {mode:'official_resource_hubs',score:91,service:r,source:r.source_url,grounded:true,reply:lang==='hi'?`🔗 **आधिकारिक दस्तावेज़/पोर्टल सूची**\n\n${list}\n\nकिसी specific scheme/policy का नाम लिखेंगे तो मैं उसका उपलब्ध सत्यापित document link अलग से दिखाऊँगा।`:`🔗 **Official document/portal list**\n\n${list}\n\nName a specific scheme/policy and I will show its verified available document link.`};
}
module.exports={handleOfficialResourceQuery,findResourceService,looksLikeResourceQuery};

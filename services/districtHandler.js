// District/DIC access is data-driven from services.json only.
function rawOf(x){ return x?._raw || x || {}; }
function findDirectory(services=[]){ return services.map(rawOf).find(s=>s?.record_type==='Service' && s?.service_subtype==='district_directory'); }
function findDistrict(query, services=[]){
  if(!query) return null;
  const directory=findDirectory(services); if(!directory) return null;
  const q=String(query).toLowerCase().trim();
  return (directory.districts||[]).find(d=>String(d.name||'').toLowerCase()===q || String(d.name_hi||'').trim()===String(query).trim() || (d.aliases||[]).some(a=>String(a).toLowerCase()===q)) || null;
}
function findDistrictFromQuestion(question, services=[]){
  const q=String(question||'').toLowerCase();
  const directory=findDirectory(services);
  if(!directory) return null;
  // Longest-first prevents a short alias from winning over a more specific district name.
  const candidates=(directory.districts||[]).slice().sort((a,b)=>String(b.name||'').length-String(a.name||'').length);
  return candidates.find(d=>[d.name,d.name_hi,...(d.aliases||[])].filter(Boolean).some(v=>q.includes(String(v).toLowerCase()))) || null;
}

function isOdopDistrictProductQuery(question, services=[]){
  const q=String(question||'').toLowerCase();
  if(!findDirectory(services)) return false;
  const mentionsOdop=/\bodop\b|ओडोप|वन\s*डिस्ट्रिक्ट\s*वन\s*प्रोडक्ट|एक\s*जिला\s*एक\s*उत्पाद/i.test(q);
  const mentionsProduct=/\b(?:product|products|item|items|kya\s+hai|kaun\s+sa|kaun\s+si|kaunsa|kaunsi)\b/i.test(q) || /उत्पाद|प्रोडक्ट|क्या\s*है|कौन\s*सा|कौन\s*सी|क्या\s*हैं/i.test(q);
  const district=findDistrictFromQuestion(question,services);
  return Boolean(mentionsOdop && mentionsProduct && district);
}
function handleOdopDistrictProductQuery(question, context, lang){
  const services=context?.services||[];
  const directory=findDirectory(services);
  const district=findDistrictFromQuestion(question,services);
  if(!district) return {reply:lang==='hi'?'कृपया जिले का नाम बताइए ताकि मैं उस जिले का वर्तमान ODOP उत्पाद बता सकूँ।':'Please provide the district name so I can give the current ODOP product for that district.',mode:'odop_district_missing_district',score:92,service:directory};
  const products=Array.isArray(district.odop_products)?district.odop_products.filter(Boolean):[];
  if(!products.length) return {reply:lang==='hi'?`**${district.name}** के वर्तमान ODOP उत्पाद का सत्यापित रिकॉर्ड अभी उपलब्ध नहीं है। आधिकारिक ODOP पोर्टल देखें: ${district.odop_source_url||'https://odopup.in/en/districts'}`:`A verified current ODOP product record is not available for **${district.name}**. Check the official ODOP portal: ${district.odop_source_url||'https://odopup.in/en/districts'}`,mode:'odop_district_product_unavailable',score:82,district,service:directory};
  const portal=district.odop_source_url||'https://odopup.in/en/districts';
  const list=products.map(x=>`• ${x}`).join('\n');
  const reply=lang==='hi'
    ? `🎯 **${district.name} — वर्तमान ODOP उत्पाद**\n\n${list}\n\n🔗 **आधिकारिक ODOP स्रोत:** ${portal}\n\n*उत्पाद सूची 31-08-2026 को आधिकारिक ODOP पोर्टल से मैप की गई है।*`
    : `🎯 **${district.name} — Current ODOP product(s)**\n\n${list}\n\n🔗 **Official ODOP source:** ${portal}\n\n*Product mapping refreshed from the official ODOP portal on 31-Aug-2026.*`;
  return {reply,mode:'odop_district_product',score:99,district,service:directory,source:portal,grounded:true};
}

function handleDicQuery(question, context, lang){
  const fromQuestion=findDistrictFromQuestion(question,context?.services||[]);
  const districtName=fromQuestion?.name || context?.userProfile?.district;
  const directory = findDirectory(context?.services||[]);
  if(!districtName) return {reply:lang==='hi'?'कृपया अपने जिले का नाम बताएँ ताकि मैं आपके जिले की DIC जानकारी दे सकूँ।':'Please tell me your district name so I can provide the DIC information.',mode:'process', submode:'dic_info_missing_district', service: directory ? {...directory, record_type:'Service', service_subtype:'district_directory'} : undefined};
  const district=findDistrict(districtName,context?.services||[]);
  if(!district?.dic) return {
    reply:lang==='hi'
      ? `🏢 **${districtName}**

मुझे अभी इस जिले के DIC कार्यालय का सत्यापित वर्तमान पता/फोन/ईमेल उपलब्ध नहीं मिला है। मैं अनुमान लगाकर contact detail नहीं दूँगा।

🌐 **आधिकारिक जिला वेबसाइट:** ${district.official_district_portal || 'उपलब्ध नहीं'}

वहाँ के उद्योग/जिला प्रशासन अनुभाग से वर्तमान DIC/District Industries & Enterprise Promotion Centre की जानकारी सत्यापित करें।`
      : `🏢 **${districtName}**

I could not verify a current DIC office address/phone/email for this district from the current source set, so I will not guess.

🌐 **Official district website:** ${district.official_district_portal || 'N/A'}

Use the Industries/District Administration section there to verify the current DIC/District Industries & Enterprise Promotion Centre details.`,
    mode:'dic_info_partial', score:88,
    service: directory ? {...directory, record_type:'Service', service_subtype:'district_directory'} : undefined,
    district
  };
  const d=district.dic;
  const map=d.gmaps_link || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.office_name||'District Industries Centre'}, ${d.address||districtName}, Uttar Pradesh`)}`;
  const staleNote = d.verification_note || null;
  const reply=lang==='hi'?`🏢 **${d.office_name}**\n\n📍 **पता:** ${d.address}\n📞 **फ़ोन:** ${d.phone||'उपलब्ध नहीं'}\n✉️ **ईमेल:** ${d.email||'उपलब्ध नहीं'}\n🗺️ **मैप:** ${map}\n\n**कहाँ जाएँ/किससे मिलें:** संबंधित **DIC / District Industries & Enterprise Promotion Centre** में योजना के आवेदन, मार्गदर्शन और स्थानीय सत्यापन के लिए संपर्क करें। योजना के अनुसार अंतिम स्वीकृति/दस्तावेज़ बैंक, विभाग या समिति स्तर पर हो सकती है।${staleNote?`\n\n> ℹ️ ${staleNote}`:''}`:`🏢 **${d.office_name}**\n\n📍 **Address:** ${d.address}\n📞 **Phone:** ${d.phone||'N/A'}\n✉️ **Email:** ${d.email||'N/A'}\n🗺️ **Map:** ${map}\n\n**Where to go / whom to meet:** Contact the relevant **DIC / District Industries & Enterprise Promotion Centre** for application guidance, local verification and scheme handholding. Final approval/document requirements may depend on the bank, department or committee for the specific scheme.${staleNote?`\n\n> ${staleNote}`:''}`;
  return {reply,mode:'dic_info',score:95,service:{...district,record_type:'Service',service_subtype:'district_directory'}};
}

function isDistrictApplicationQuery(question, services=[]) {
  const q=String(question||'').toLowerCase();
  const district=findDistrictFromQuestion(question,services);
  if(!district) return false;
  const localApply=/(?:\bkahan\b|\bkahaan\b|\bwhere\b|\bapply\b|\bapplication\b|\bkaise\b|\bprocess\b|\boffice\b|\baddress\b|\bcontact\b|\bkis(?:se|ko)\b)|कहाँ|कहां|आवेदन|अप्लाई|कार्यालय|दफ्तर|पता|संपर्क|किससे|किसको|कैसे/i.test(q);
  const districtHelp=/(?:odop|scheme|yojana|msme|udyog|business|enterprise|loan|subsidy|cfc|training)|ओडोप|योजना|एमएसएमई|उद्योग|व्यवसाय|ऋण|लोन|सब्सिडी|सीएफसी|प्रशिक्षण/i.test(q);
  // Pure location/application questions belong to the district directory
  // handler. A full advisory request containing recommendation, investment,
  // subsidy or documents must continue to the advisor/recommendation pipeline.
  const fullAdvisor=/(?:best|suitable|recommend|mere\s+liye|investment|project|documents?|subsidy|grant|loan\s+amount|compare)|सबसे\s+अच्छी|उपयुक्त|सुझाव|मेरे\s+लिए|निवेश|परियोजना|दस्तावेज|सब्सिडी|अनुदान/i.test(q);
  return localApply && districtHelp && !fullAdvisor;
}
function handleDistrictApplicationQuery(question, context, lang='hi') {
  const services=context?.services||[];
  const district=findDistrictFromQuestion(question,services);
  if(!district) return null;
  const dic=district.dic||null;
  const odopPortal=district.odop_source_url||'https://odopup.in/en/districts';
  const schemePortal='https://msme1connect.up.gov.in/';
  const lines=[];
  if(dic){
    const map=dic.gmaps_link || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${dic.office_name||'District Industries Centre'}, ${dic.address||district.name}, Uttar Pradesh`)}`;
    if(lang==='hi') lines.push(`🏢 **DIC:** ${dic.office_name}`), lines.push(`📍 **पता:** ${dic.address}`), lines.push(`📞 **फ़ोन:** ${dic.phone||'उपलब्ध नहीं'}`), lines.push(`✉️ **ईमेल:** ${dic.email||'उपलब्ध नहीं'}`), lines.push(`🗺️ **मैप:** ${map}`);
    else lines.push(`🏢 **DIC:** ${dic.office_name}`), lines.push(`📍 **Address:** ${dic.address}`), lines.push(`📞 **Phone:** ${dic.phone||'N/A'}`), lines.push(`✉️ **Email:** ${dic.email||'N/A'}`), lines.push(`🗺️ **Map:** ${map}`);
  } else {
    lines.push(lang==='hi'
      ? `🏢 **${district.name} DIC**

इस जिले के DIC का वर्तमान verified address/phone इस data set में उपलब्ध नहीं है। मैं अनुमान नहीं लगाऊँगा।`
      : `🏢 **${district.name} DIC**

A current verified DIC address/phone is not present in the current data set, so I will not guess.`);
    if(district.official_district_portal) lines.push((lang==='hi'?'🌐 **आधिकारिक जिला पोर्टल:** ':'🌐 **Official district portal:** ')+district.official_district_portal);
  }
  lines.push(lang==='hi'
    ? `
**आवेदन के लिए:** योजना के अनुसार आवेदन **UP MSME / संबंधित आधिकारिक portal** पर किया जा सकता है; ODOP-संबंधित मामलों के लिए ODOP portal भी देखें। योजना के अनुसार DIC/बैंक/समिति की भूमिका अलग हो सकती है।

🔗 **UP MSME 1-Connect:** ${schemePortal}
🔗 **ODOP:** ${odopPortal}`
    : `
**For application:** use the official UP MSME / scheme portal as applicable; for ODOP matters also check the ODOP portal. The DIC/bank/committee role depends on the scheme.

🔗 **UP MSME 1-Connect:** ${schemePortal}
🔗 **ODOP:** ${odopPortal}`);
  return {reply:lines.join('\n'),mode:'district_application_guidance',score:97,district,service:findDirectory(services)};
}

module.exports={findDistrict,findDistrictFromQuestion,handleDicQuery,isOdopDistrictProductQuery,handleOdopDistrictProductQuery,isDistrictApplicationQuery,handleDistrictApplicationQuery};

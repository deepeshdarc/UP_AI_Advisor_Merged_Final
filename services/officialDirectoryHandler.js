'use strict';
function norm(v){return String(v||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();}
function findDepartmentDirectory(services=[]){return services.map(x=>x?._raw||x).find(x=>x?.record_type==='Service'&&x?.service_subtype==='department_directory')||null;}
function isDepartmentDirectoryQuery(q){
 const s=norm(q);
 // Let the dedicated DIC/district handlers answer local-office questions;
 // the department directory is for department/agency/authority discovery.
 if (/\b(?:dic|district industries centre|district industrial centre|jila udyog|जिला उद्योग|उद्योग केंद्र)\b/i.test(s)) return false;
 // A named service portal request (e.g. `Udyam registration ka portal`)
 // belongs to the service/scheme resolver, not the department directory.
 // Department directory should win only when the user is actually asking for
 // a department/agency/authority/office directory.
 const hasNamedServicePortal = /\b(?:udyam|msme classification|msme|gem|mudra|pmegp|odop|cm[- ]yuva|mysy|vssy)\b/i.test(s)
   && /\b(?:portal|website|url)\b|पोर्टल|वेबसाइट/i.test(s)
   && !/\b(?:department|agency|authority|office|directory|vibhag|karyalaya|kisse milu|kisse milna)\b|विभाग|एजेंसी|प्राधिकरण|कार्यालय/i.test(s);
 if (hasNamedServicePortal) return false;
 return /\b(?:department|departments|agency|agencies|authority|office|portal|website|where to apply|kisse milu|kisse milna|vibhag|विभाग|एजेंसी|प्राधिकरण|कार्यालय|पोर्टल)\b/i.test(s)
   && /\b(?:msme|industry|industries|investment|nivesh|business|businesses|udyam|scheme|yojana|loan|clearance|approval|उद्योग|उद्यम|निवेश|व्यवसाय|योजना|ऋण|अनुमोदन)\b/i.test(s);
}
function resolveDepartment(q,directory){
 const s=norm(q); const items=directory?.departments||[]; return items.find(d=>{
   const hay=norm([d.name,d.description,d.category].filter(Boolean).join(' ')); return [d.name,d.category,d.description].filter(Boolean).some(v=>s.includes(norm(v))) || (hay.includes('nivesh mitra')&&s.includes('nivesh mitra'));
 })||null;
}
function handleOfficialDepartmentQuery(question,services,lang='hi'){
 const dir=findDepartmentDirectory(services); if(!dir||!isDepartmentDirectoryQuery(question)) return null;
 const d=resolveDepartment(question,dir); const langHi=lang==='hi';
 if(!d){
  const top=(dir.departments||[]).slice(0,10);
  const list=top.map(x=>`• **${x.name}** — ${x.description||''} — ${x.url}`).join('\n');
  return {mode:'department_directory',score:94,service:dir,reply:langHi?`**UP MSME के आधिकारिक विभाग/सपोर्ट पोर्टल**\n\n${list}\n\nपूरी सत्यापित सूची: ${dir.source_url}`:`**Official UP MSME department/support directory**\n\n${list}\n\nFull verified list: ${dir.source_url}`,source:dir.source_url,grounded:true};
 }
 return {mode:'department_directory',score:99,service:dir,department:d,source:dir.source_url,grounded:true,reply:langHi?`🏛️ **${d.name}**\n\n**भूमिका:** ${d.description||'उपलब्ध नहीं'}\n\n🔗 **आधिकारिक वेबसाइट:** ${d.url}\n\nसंपर्क/कार्यालय की स्थानीय जानकारी के लिए संबंधित आधिकारिक विभागीय/जिला स्रोत देखें। मैं अप्रमाणित local contact अनुमान से नहीं दूँगा।`:`🏛️ **${d.name}**\n\n**Role:** ${d.description||'Not available'}\n\n🔗 **Official website:** ${d.url}\n\nFor local office/contact details, use the relevant official departmental/district source. I will not infer unverified local contacts.`};
}
module.exports={handleOfficialDepartmentQuery,isDepartmentDirectoryQuery,findDepartmentDirectory};

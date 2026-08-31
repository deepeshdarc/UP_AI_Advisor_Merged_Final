// Legacy-compatible, data-backed knowledge helper. No business facts live in this module.
function norm(v){return String(v??'').toLowerCase().normalize('NFKC').replace(/\s+/g,' ').trim();}
function recordsFrom(context={}){return [...(context.schemes||[]),(context.services||[])].map(x=>x?._raw||x).filter(Boolean);}
function findNodesByQuery(query, context={}){
 const q=norm(query); return recordsFrom(context).filter(r=>[r.id,r.name,r.name_hi,r.short_name,r.keywords,r.synonyms,r.colloquial_searches,r.hinglish_queries,r.related_questions,r.common_questions].flat().filter(Boolean).some(v=>q.includes(norm(v)))).slice(0,10);
}
function getNode(id,context={}){return recordsFrom(context).find(r=>String(r.id||r.scheme_id)===String(id))||null;}
function getRelatedNodes(id,context={}){const r=getNode(id,context);return r?[r]:[];}
function getAnswer(query,context={}){const r=findNodesByQuery(query,context)[0];return r?.description_hi||r?.description||null;}
function buildKnowledgeReply(foundNodes=[]){return foundNodes.map(r=>`**${r.name_hi||r.name}**\n${r.description_hi||r.description||''}`).join('\n\n')||null;}
function handleKnowledgeQuery(question,lang,context={}){const nodes=findNodesByQuery(question,context);return nodes.length?{reply:buildKnowledgeReply(nodes),mode:'knowledge_dynamic'}:null;}
module.exports={getNode,getRelatedNodes,findNodesByQuery,getAnswer,buildKnowledgeReply,handleKnowledgeQuery};

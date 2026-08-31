// services/knowledgeHandler.js
const knowledgeGraph = require('./knowledgeGraph');

function handleKnowledgeQuery(question, lang) {
  const lower = question.toLowerCase();
  
  // 🔥 Funding-related queries ko skip karein (taaki funding handler chal sake)
  const fundingKeywords = ['kitna', 'कितना', 'contribution', 'dena', 'देना', 'hoga', 'होगा', 'crore', 'करोड़', 'core', 'cr', 'lakh', 'लाख', 'project', 'प्रोजेक्ट'];
  const isFundingQuery = fundingKeywords.some(kw => lower.includes(kw));
  if (isFundingQuery) {
    return null; // Funding handler ko bhej do
  }
  
  // 1. Check pre-defined QA (sirf definition queries ke liye)
  const isDefinitionQuery = /(kya hai|kya he|what is|meaning|मतलब|क्या है|क्या हे)/i.test(question);
  if (isDefinitionQuery) {
    const answer = knowledgeGraph.getAnswer(question);
    if (answer) {
      return { reply: answer, mode: 'knowledge_qa' };
    }
  }
  
  // 2. Find matching nodes (short queries, like "SPV", "CFC")
  const words = lower.split(/\s+/);
  // Agar query bahut lambi hai (jaise "MSE-CDP ki eligibility kya hai") toh scheme detail handle karegi
  if (words.length <= 4) {
    const nodes = knowledgeGraph.findNodesByQuery(question);
    if (nodes && nodes.length > 0) {
      const reply = knowledgeGraph.buildKnowledgeReply(nodes);
      return { reply, mode: 'knowledge_graph' };
    }
  }
  
  // Agar kuch match nahi kiya toh null return karein – aage ke handlers (scheme search, etc.) chalenge
  return null;
}

module.exports = { handleKnowledgeQuery };
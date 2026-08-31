// services/rankingEngine.js
function calculateRelevance(query, item, getText) {
    const qWords = query.toLowerCase().split(/\s+/);
    const text = getText(item).toLowerCase();
    const textWords = text.split(/\s+/);
    
    let score = 0;
    
    // Exact match bonus
    if (text.includes(query.toLowerCase())) {
        score += 10;
    }
    
    // Word match count
    let matches = 0;
    for (const qw of qWords) {
        if (textWords.some(tw => tw.includes(qw) || qw.includes(tw))) {
            matches++;
        }
    }
    score += matches * 2;
    
    // Boost for shorter text (more relevant)
    if (textWords.length > 0) {
        score += 5 / Math.sqrt(textWords.length);
    }
    
    // Boost for keywords (if item has keywords)
    if (item.keywords && Array.isArray(item.keywords)) {
        const kwMatches = item.keywords.filter(kw => 
            qWords.some(qw => kw.toLowerCase().includes(qw))
        ).length;
        score += kwMatches * 3;
    }
    
    return score;
}

// services/rankingEngine.js
// 🔥 Simple but effective ranking engine

function rankResults(query, results) {
  if (!results || results.length === 0) return [];
  
  const q = query.toLowerCase();
  const scored = results.map(item => {
    let score = 0;
    const name = (item.name || '').toLowerCase();
    const keywords = (item.keywords || []).map(k => k.toLowerCase());
    const id = (item.id || '').toLowerCase();
    
    // Exact name match gets highest score
    if (name === q) score += 100;
    else if (name.includes(q)) score += 50;
    
    // Keyword match
    if (keywords.some(k => k.includes(q) || q.includes(k))) score += 30;
    
    // ID match
    if (id.includes(q)) score += 20;
    
    // Partial word match
    const qWords = q.split(/\s+/);
    for (const w of qWords) {
      if (w.length > 2) {
        if (name.includes(w)) score += 10;
        if (keywords.some(k => k.includes(w))) score += 5;
      }
    }
    
    return { ...item, score };
  });
  
  // Sort by score descending
  scored.sort((a, b) => b.score - a.score);
  
  // Remove score from final output (clean)
  return scored.map(({ score, ...rest }) => rest);
}
module.exports = { calculateRelevance, rankResults };
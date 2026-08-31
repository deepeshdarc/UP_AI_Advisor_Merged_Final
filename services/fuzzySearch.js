// services/fuzzySearch.js
// Simple Levenshtein distance based fuzzy search

function levenshteinDistance(a, b) {
    const matrix = [];
    for (let i = 0; i <= b.length; i++) {
        matrix[i] = [i];
    }
    for (let j = 0; j <= a.length; j++) {
        matrix[0][j] = j;
    }
    for (let i = 1; i <= b.length; i++) {
        for (let j = 1; j <= a.length; j++) {
            if (b[i-1] === a[j-1]) {
                matrix[i][j] = matrix[i-1][j-1];
            } else {
                matrix[i][j] = Math.min(
                    matrix[i-1][j-1] + 1,
                    matrix[i][j-1] + 1,
                    matrix[i-1][j] + 1
                );
            }
        }
    }
    return matrix[b.length][a.length];
}

function fuzzyMatch(query, text, threshold = 0.7) {
    const queryWords = query.toLowerCase().split(/\s+/);
    const textWords = text.toLowerCase().split(/\s+/);
    
    let totalDistance = 0;
    let totalLength = 0;
    
    for (const qw of queryWords) {
        let bestMatch = Infinity;
        for (const tw of textWords) {
            const dist = levenshteinDistance(qw, tw);
            const maxLen = Math.max(qw.length, tw.length);
            if (maxLen > 0) {
                const normalizedDist = dist / maxLen;
                if (normalizedDist < bestMatch) {
                    bestMatch = normalizedDist;
                }
            }
        }
        if (bestMatch !== Infinity) {
            totalDistance += bestMatch;
            totalLength += 1;
        }
    }
    
    if (totalLength === 0) return false;
    const avgDistance = totalDistance / totalLength;
    return avgDistance <= (1 - threshold);
}

function fuzzySearch(query, items, getText, threshold = 0.7) {
    const results = [];
    for (const item of items) {
        const text = getText(item);
        if (fuzzyMatch(query, text, threshold)) {
            results.push(item);
        }
    }
    return results;
}

module.exports = { levenshteinDistance, fuzzyMatch, fuzzySearch };
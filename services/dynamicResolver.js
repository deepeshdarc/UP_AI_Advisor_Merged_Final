// Generic, data-driven scheme resolver used by legacy/unit-test callers.
// It intentionally knows nothing about individual scheme IDs or names.

function normalize(text = '') {
    return String(text)
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[_-]+/g, ' ')
        .replace(/[^\p{L}\p{N}\s]/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const STOP = new Set([
    'the','a','an','for','to','of','and','in','on','me','mein','hai','he','ka','ki','ke',
    'yojana','scheme','subsidy','benefit','benefits','information','info','about','what',
    'kya','kaise','kaisi','mujhe','mila','mile','milti','chahiye','please','batao','bataiye',
    'government','sarkari','yojna'
]);

function tokens(text) {
    return [...new Set(normalize(text).split(/\s+/).filter(t => t.length >= 2 && !STOP.has(t)))];
}

function collectFields(record) {
    const fields = [
        record?.name, record?.short_name, record?.name_hi, record?.description,
        record?.objective, record?.benefits, record?.eligibility, record?.category,
        record?.keywords, record?.colloquial_searches, record?.hinglish_queries,
        record?.related_questions, record?.typo_variants, record?.target_beneficiaries,
        record?.applicant_type, record?.sector
    ];
    return fields.flatMap(v => Array.isArray(v) ? v : [v]).filter(Boolean);
}

function scoreRecord(query, record) {
    const q = tokens(query);
    if (!q.length) return 0;
    const meta = tokens(collectFields(record).join(' '));
    const set = new Set(meta);
    let score = 0;
    for (const token of q) {
        if (set.has(token)) score += 1;
        else if (meta.some(m => m.length >= 4 && (m.startsWith(token) || token.startsWith(m)))) score += 0.7;
    }

    const nq = normalize(query);
    const names = [record?.name, record?.short_name, record?.name_hi].filter(Boolean).map(normalize);
    for (const name of names) {
        if (name && nq.includes(name)) score += 5;
    }
    return score;
}

function findLikelySchemes(query, schemes, options = {}) {
    if (!query || !Array.isArray(schemes)) return [];
    const minScore = Number.isFinite(options.minScore) ? options.minScore : 1;
    const limit = Number.isFinite(options.limit) ? options.limit : 5;
    return schemes
        .map((scheme, index) => ({ scheme, score: scoreRecord(query, scheme), index }))
        .filter(item => item.score >= minScore)
        .sort((a, b) => b.score - a.score || a.index - b.index)
        .slice(0, limit)
        .map(item => item.scheme);
}

module.exports = { findLikelySchemes };

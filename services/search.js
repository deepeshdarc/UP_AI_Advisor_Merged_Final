// services/search.js
const { extractAmount, extractAge } = require("../utils/helpers");
const { fuzzySearch } = require('./fuzzySearch');

const helpers = require('../utils/helpers');
const { getSearchConfig } = require('./searchConfig');

// ================================================================
// 🔥 SAFE NORMALIZE (हिंदी को सुरक्षित रखता है)
// ================================================================
function safeNormalizeText(text) {
    if (text === null || typeof text === 'undefined') {
        return '';
    }
    // हमेशा अपना robust normalization use करें जो Devanagari को रखता है
    return String(text)
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ') // Hindi range keep
        .replace(/\s+/g, ' ')
        .trim();
}

// Generic language terms that carry little scheme relevance.
// These are intentionally query-language terms, not scheme names or IDs.
const GENERIC_QUERY_TERMS = new Set([
    'scheme', 'schemes', 'yojana', 'yojanas', 'योजना', 'योजनाएं', 'योजनाएँ',
    'best', 'better', 'recommend', 'recommended', 'which', 'what', 'how',
    'mere', 'meri', 'liya', 'liye', 'ka', 'ke', 'ki', 'kya', 'hai', 'hain',
    'who', 'can', 'me', 'my', 'for', 'the', 'a', 'an', 'is', 'are',
    'सबसे', 'अच्छी', 'अच्छा', 'कौन', 'कौनसी', 'कौन', 'सी', 'के', 'का', 'की', 'रहेगी', 'रहेगा', 'रहेंगे', 'चाहिए', 'उपयुक्त', 'मिल सकता', 'मिल सकती', 'मिलेगा', 'मिलेगी', 'होगा', 'होगी',
    'लिए', 'मेरे', 'मेरी', 'है', 'हैं', 'कौनसी', 'कौन सी', 'बता', 'बताइए', 'age', 'उम्र', 'साल', 'वर्ष'
]);


// -----------------------------------------------------------------
// Generic Devanagari -> Roman search form.
// This is language infrastructure, not business/domain data. It lets
// Romanized Hindi/Hinglish queries match Hindi JSON metadata without
// adding scheme-specific aliases in JavaScript.
// -----------------------------------------------------------------
const DEVANAGARI_VOWELS = {
    'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au'
};
const DEVANAGARI_MATRAS = {
    'ा':'aa','ि':'i','ी':'ee','ु':'u','ू':'oo','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ॅ':'e','ॉ':'o'
};
const DEVANAGARI_CONSONANTS = {
    'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'ng','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'ny',
    'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n',
    'प':'p','फ':'ph','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v',
    'श':'sh','ष':'sh','स':'s','ह':'h','ळ':'l','क़':'q','ख़':'kh','ग़':'gh','ज़':'z','ड़':'r','ढ़':'rh','फ़':'f'
};
const DEVANAGARI_SIGNS = {'ं':'n','ँ':'n','ः':'h','़':'','ऽ':''};

function romanizeDevanagariWord(word) {
    const chars = Array.from(String(word || ''));
    let out = '';
    let pendingConsonant = false;
    for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        if (DEVANAGARI_VOWELS[ch]) {
            out += DEVANAGARI_VOWELS[ch];
            pendingConsonant = false;
            continue;
        }
        if (DEVANAGARI_CONSONANTS[ch]) {
            out += DEVANAGARI_CONSONANTS[ch];
            pendingConsonant = true;
            continue;
        }
        if (DEVANAGARI_MATRAS[ch]) {
            if (pendingConsonant) {
                out += DEVANAGARI_MATRAS[ch];
                pendingConsonant = false;
            } else out += DEVANAGARI_MATRAS[ch];
            continue;
        }
        if (ch === '्') {
            if (pendingConsonant) {
                // Remove the inherent vowel that would otherwise be attached
                // to the preceding consonant. Consonant is already emitted.
                pendingConsonant = false;
            }
            continue;
        }
        if (DEVANAGARI_SIGNS[ch]) {
            out += DEVANAGARI_SIGNS[ch];
            pendingConsonant = false;
            continue;
        }
        if (/\s/.test(ch)) {
            out += ' ';
            pendingConsonant = false;
            continue;
        }
        out += ch;
        pendingConsonant = false;
    }
    // Devanagari generally has a final inherent "a" that is not written in
    // Romanized user text. Drop it so बुनकर -> bunakar, रोजगार -> rojagaar.
    out = out.replace(/a$/i, '');
    return out;
}

function romanizeSearchText(text) {
    const value = String(text || '');
    if (!/[\u0900-\u097f]/.test(value)) return value.toLowerCase();
    return value
        .split(/(\s+)/u)
        .map(part => /[\u0900-\u097f]/.test(part) ? romanizeDevanagariWord(part) : part)
        .join('')
        .toLowerCase();
}

function normalizedTokenSimilarity(a, b) {
    const left = String(a || '').toLowerCase();
    const right = String(b || '').toLowerCase();
    if (!left || !right) return 0;
    if (left === right) return 1;
    const maxLen = Math.max(left.length, right.length);
    if (!maxLen) return 1;
    // Levenshtein is intentionally local and bounded to individual tokens.
    const prev = Array.from({length: right.length + 1}, (_, i) => i);
    for (let i = 1; i <= left.length; i++) {
        let diag = prev[0];
        prev[0] = i;
        for (let j = 1; j <= right.length; j++) {
            const above = prev[j];
            const cost = left[i - 1] === right[j - 1] ? 0 : 1;
            prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + cost);
            diag = above;
        }
    }
    return 1 - prev[right.length] / maxLen;
}

function romanizedMetadataTokenMatch(queryTokens, values) {
    const metadataTokens = [];
    for (const value of values) {
        if (!value) continue;
        const romanized = romanizeSearchText(Array.isArray(value) ? value.join(' ') : value);
        metadataTokens.push(...romanized.split(/\s+/).map(normalizeSearchToken).filter(Boolean));
    }
    let matches = 0;
    for (const qToken of queryTokens) {
        let best = 0;
        for (const mToken of metadataTokens) {
            best = Math.max(best, normalizedTokenSimilarity(qToken, mToken));
            if (best === 1) break;
        }
        // Romanized Hindi often has an extra/missing schwa vowel (e.g.
        // bunakar/bunkar). Require a meaningful token length to avoid
        // generic one/two-character false positives.
        if (qToken.length >= 4 && best >= 0.72) matches++;
    }
    return matches;
}

function normalizeSearchToken(token) {
    let value = safeNormalizeText(token);
    if (!value) return '';

    // Handle common plural/case endings without attempting language-specific NLP.
    if (/^[a-z0-9]+$/.test(value)) {
        if (value.length > 4 && value.endsWith('s')) value = value.slice(0, -1);
    } else {
        value = value.replace(/(?:ों|ें)$/u, '');
    }
    return value;
}

function getMeaningfulQueryTokens(query) {
    return [...new Set(
        safeNormalizeText(query)
            .split(/\s+/)
            .map(normalizeSearchToken)
            .filter(token => token.length >= 2 && !/^\d+$/.test(token) && !GENERIC_QUERY_TERMS.has(token))
    )];
}

function metadataTokenMatch(queryTokens, values) {
    const tokens = [];
    for (const value of values) {
        if (!value) continue;
        const normalized = safeNormalizeText(Array.isArray(value) ? value.join(' ') : value);
        tokens.push(...normalized.split(/\s+/).map(normalizeSearchToken).filter(Boolean));
    }
    const tokenSet = new Set(tokens);
    let matches = 0;
    for (const token of queryTokens) {
        if (tokenSet.has(token)) matches++;
    }
    return matches;
}

// ================================================================
// SCORING WEIGHTS (Generic weights)
// ================================================================
const WEIGHTS = {
    exactName: 500,
    keywordExact: 40,
    textContains: 5,
    idMatch: 1000,
    startupBoost: 250,
    existingBusinessBoost: 250,
    vocationBoost: 300,
    wrongSchemeForStartup: -5000,
    wrongSchemeForVocation: -5000,
    regionBoost: 5000,
    conceptBoost: 8000
};

// ================================================================
// HELPER: Get scheme keywords
// ================================================================
function getSchemeKeywords(scheme) {
    const keywordPool = [];
    const fields = ['name', 'name_hi', 'category', 'description', 'objective', 'benefits', 'eligibility', 'keywords', 'colloquial_searches'];
    for (const field of fields) {
        if (scheme[field]) {
            if (Array.isArray(scheme[field])) {
                keywordPool.push(...scheme[field]);
            } else {
                keywordPool.push(String(scheme[field]));
            }
        }
    }
    return [...new Set(keywordPool.join(' ').match(/[\p{L}\p{N}]+/gu) || [])];
}

// ================================================================
// 🔥 SCORE CALCULATION – REBUILT FOR DATA-DRIVEN ACCURACY
// ================================================================
function calculateScore(scheme, query) {
    let score = 0;

    const q_norm = safeNormalizeText(query || '');
    const name_norm = safeNormalizeText(scheme.name || '');
    const id_norm = safeNormalizeText(scheme.id || '');
    const queryTokens = getMeaningfulQueryTokens(query);
    const romanQueryTokens = getMeaningfulQueryTokens(romanizeSearchText(query));

    // Exact name/ID match (highest priority).
    if (name_norm && name_norm === q_norm) score += 20000;
    if (id_norm && id_norm === q_norm) score += 20000;

    // Exact scheme identifiers/names mentioned inside a longer user query
    // must outrank broad descriptive matches from unrelated schemes.
    const shortName = safeNormalizeText(scheme.short_name || '');
    if (name_norm && name_norm.length >= 4 && q_norm.includes(name_norm)) score += 6000;
    if (shortName && shortName.length >= 3 && q_norm.includes(shortName)) score += 7000;
    if (id_norm && id_norm.length >= 4 && q_norm.includes(id_norm)) score += 8000;

    // Strong phrase matches from scheme-provided metadata.
    const phraseFields = [
        'colloquial_searches',
        'hinglish_queries',
        'related_questions',
        'typo_variants'
    ];
    for (const field of phraseFields) {
        const values = Array.isArray(scheme[field]) ? scheme[field] : [scheme[field]];
        for (const phrase of values) {
            const phrase_norm = safeNormalizeText(phrase);
            if (phrase_norm && q_norm.includes(phrase_norm)) {
                const fieldWeight =
                    field === 'colloquial_searches' ? 900 :
                    field === 'hinglish_queries' ? 850 :
                    field === 'related_questions' ? 750 : 650;
                score += fieldWeight + Math.min(phrase_norm.length, 40) * 8;
                break;
            }
        }
    }

    // Metadata token matching. More specific metadata gets more weight than
    // generic descriptive text, while generic query words are ignored.
    const keywordMatches = metadataTokenMatch(queryTokens, scheme.keywords || []);
    const beneficiaryMatches = metadataTokenMatch(queryTokens, scheme.target_beneficiaries || []);
    const applicantMatches = metadataTokenMatch(queryTokens, scheme.applicant_type || []);
    const sectorMatches = metadataTokenMatch(queryTokens, scheme.sector || []);
    const categoryMatches = metadataTokenMatch(queryTokens, scheme.category || '');
    const nameMatches = metadataTokenMatch(queryTokens, [scheme.name, scheme.name_hi]);
    const textMatches = metadataTokenMatch(queryTokens, [
        scheme.description,
        scheme.objective,
        scheme.objective_why,
        scheme.benefits,
        scheme.eligibility
    ]);
    const romanizedMatches = romanizedMetadataTokenMatch(romanQueryTokens, [
        scheme.name_hi,
        scheme.description_hi,
        scheme.eligibility_hi,
        scheme.benefits_hi,
        scheme.keywords,
        scheme.colloquial_searches,
        scheme.hinglish_queries,
        scheme.typo_variants,
        scheme.related_questions
    ]);

    // Exact identity tokens from the declared scheme name are strong signals.
    // We intentionally do NOT boost every keyword (e.g. "subsidy"), because
    // broad benefit words occur across many schemes.
    const nameIdentityTokens = new Set(
        [scheme.name, scheme.short_name, scheme.name_hi]
            .filter(Boolean)
            .flatMap(value => safeNormalizeText(value).split(/\s+/).filter(token => token.length >= 4 && !GENERIC_QUERY_TERMS.has(token)))
    );
    const exactNameIdentityHits = queryTokens.filter(token => nameIdentityTokens.has(token)).length;
    score += exactNameIdentityHits * 7000;

    // Strong identity aliases are detectable from the data itself: acronyms
    // and hyphenated programme labels are commonly supplied as short names
    // (e.g. CM-YUVA, MSE-CDP, PMEGP). Do not encode any specific values here.
    const identityPhrases = [
        ...(Array.isArray(scheme.keywords) ? scheme.keywords : [scheme.keywords]),
        ...(Array.isArray(scheme.colloquial_searches) ? scheme.colloquial_searches : [scheme.colloquial_searches])
    ].filter(value => value && (/[A-Z]{3,}/.test(String(value)) || /-/.test(String(value))))
     .map(safeNormalizeText)
     .filter(value => value.length >= 3);
    const exactIdentityPhraseHits = identityPhrases.filter(value => q_norm.includes(value)).length;
    score += exactIdentityPhraseHits * 12000;

    score += keywordMatches * 260;
    score += beneficiaryMatches * 240;
    score += applicantMatches * 220;
    score += sectorMatches * 180;
    score += nameMatches * 180;
    score += categoryMatches * 120;
    score += textMatches * 30;
    score += romanizedMatches * 220;

    // Age-aware signal: when the user explicitly supplies an age, prefer
    // eligible schemes that actually publish age metadata over unrestricted
    // schemes. The eligibility filter remains the source of truth elsewhere.
    const ageMatch = safeNormalizeText(query).match(/(?:age|उम्र|साल|वर्ष|मेरी उम्र|meri umar)\s*(?:is|hai|है)?\s*(\d{1,3})/i);
    if (ageMatch) {
        const age = Number(ageMatch[1]);
        const minAge = scheme.age_min !== undefined && scheme.age_min !== null ? Number(scheme.age_min) : null;
        const maxAge = scheme.age_max !== undefined && scheme.age_max !== null ? Number(scheme.age_max) : null;

        if (Number.isFinite(age)) {
            if (minAge !== null && maxAge !== null) score += 300;
            else if (minAge !== null || maxAge !== null) score += 220;
            if (minAge !== null && age >= minAge) score += 50;
            if (maxAge !== null && age <= maxAge) score += 50;
        }
    }

    // Generic recommendation queries can legitimately have no informative
    // domain token. Keep results available by using metadata richness only as
    // a deterministic, data-driven tie-breaker instead of returning nothing.
    if (queryTokens.length === 0) {
        const metadataRichness = [
            scheme.benefits,
            scheme.eligibility,
            scheme.objective_why || scheme.objective,
            scheme.keywords,
            scheme.colloquial_searches,
            scheme.related_questions
        ].reduce((count, value) => {
            if (Array.isArray(value)) return count + Math.min(value.length, 3);
            return count + (value ? 1 : 0);
        }, 0);
        score += Math.min(metadataRichness, 12);
    }

    return score;
}

// ================================================================
// MAIN SEARCH FUNCTION (Returns only the top match)
// ================================================================
function normalizeSchemeCollection(allSchemes) {
    if (Array.isArray(allSchemes)) return allSchemes;
    if (allSchemes && Array.isArray(allSchemes.schemes)) return allSchemes.schemes;
    if (allSchemes && Array.isArray(allSchemes.data)) return allSchemes.data;
    if (allSchemes && Array.isArray(allSchemes.items)) return allSchemes.items;
    return [];
}

function searchScheme(query, allSchemes) {
    if (!query) return null;
    const collection = normalizeSchemeCollection(allSchemes);
    if (!collection.length) return null;

    const scored = collection
        .map(scheme => ({
            scheme: transformScheme(scheme),
            score: calculateScore(scheme, query)
        }))
        .sort((a, b) => b.score - a.score);

    if (!scored.length) return null;
    // Minimum score threshold to avoid irrelevant matches
    if (scored[0].score < getSearchConfig().singleResultMinScore) return null;

    return scored[0].scheme;
}

// ================================================================
// 🔥 SEARCH WITH FILTER (Returns top N matches - used for ambiguity)
// ================================================================
function searchAndFilterSchemes(query, allSchemes, options = {}) {
    const config = getSearchConfig();
    const requestedLimit = options.limit == null ? config.defaultLimit : Number(options.limit);
    const limit = Math.min(config.maxResultLimit, Math.max(1, Number.isFinite(requestedLimit) ? Math.floor(requestedLimit) : config.defaultLimit));
    const minScore = options.minScore == null ? config.defaultMinScore : Number(options.minScore);

    if (!query || !Array.isArray(allSchemes)) return [];

    const scored = allSchemes
        .map(scheme => ({
            scheme: scheme,
            score: calculateScore(scheme, query)
        }))
        .filter(item => item.score >= minScore)
        .sort((a, b) => b.score - a.score);

    // Take top 'limit' results and transform them
    return scored.slice(0, limit).map(item => ({ score: item.score, ...transformScheme(item.scheme) }));
}

// ================================================================
// UTILITY/TRANSFORM FUNCTIONS
// ================================================================
function transformScheme(scheme) {
    if (!scheme) return null;
    const raw = scheme._raw || scheme;
    const recordType = raw.record_type || (raw._isService ? 'Service' : 'Scheme');
    return {
        scheme_id: raw.id || raw.scheme_id || "",
        name: raw.name || raw.scheme_name || "",
        short_name: raw.short_name || "",
        hindi_name: raw.name_hi || "",
        title: raw.name || raw.scheme_name || "",
        category: raw.category || "",
        department: raw.department || raw.implementing_agency || raw.category || '',
        description: raw.description || "",
        objective: raw.objective || raw.description || "",
        eligibility: Array.isArray(raw.eligibility) ? raw.eligibility.join('; ') : raw.eligibility || "",
        benefits: Array.isArray(raw.benefits) ? raw.benefits.join('; ') : raw.benefits || "",
        max_limit: raw.max_limit || raw.maxLimit || '',
        ageMin: raw.age_min || raw.minAge || 'N/A',
        ageMax: raw.age_max || raw.maxAge || 'N/A',
        keywords: raw.keywords || [],
        _raw: raw,
        _isService: raw._isService || false,
        record_type: recordType
    };
}

function getSchemeById(schemeId, schemesArray) {
    if (!schemesArray) return null;
    const scheme = schemesArray.find(s => s.id === schemeId);
    return scheme ? transformScheme(scheme) : null;
}

function getSchemeByName(name, schemesArray) {
     if (!schemesArray) return null;
    const searchName = safeNormalizeText(name);
        const scheme = schemesArray.find(s => safeNormalizeText(s.name) === searchName || safeNormalizeText(s.name_hi) === searchName);
    return scheme ? transformScheme(scheme) : null;
}

function isListAllQuery(question = "") {
    const q = safeNormalizeText(question);
    const listKeywords = [
        "all schemes", "list all", "sabhi yojnaye", "sabhi yojana",
        "kaun kaun si", "sab", "sabhi", "saari", "sari",
        "list of schemes", "list all schemes", "all types of schemes"
    ];
    return listKeywords.some(keyword => q.includes(keyword));
}

// ================================================================
// EXPORTS
// ================================================================
module.exports = {
    searchScheme,
    searchAndFilterSchemes,
    getSchemeById,
    getSchemeByName,
    isListAllQuery,
    transformScheme,
    _internal: {
        calculateScore,
        romanizeSearchText,
        normalizedTokenSimilarity,
    }
};
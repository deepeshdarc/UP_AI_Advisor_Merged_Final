// utils/helpers.js

/**
 * Extracts an amount in lakhs from a text string.
 * @param {string} text The text to parse.
 * @returns {number|null} The extracted amount in lakhs or null.
 */
function extractAmount(text) {
    if (text === null || text === undefined) return null;
    const q = String(text);

    const convert = (value, unit = '') => {
        let v = Number(value);
        const u = String(unit || '').toLowerCase();
        if (!Number.isFinite(v)) return null;
        if (u.includes('crore') || u.includes('करोड़') || u === 'cr') v *= 100;
        else if (u.includes('thousand') || u.includes('हजार')) v /= 100;
        return v;
    };

    // 1) Explicit monetary units are strongest evidence. This prevents
    //    "meri age 22 hai, 15 lakh chahiye" from extracting 22 as the amount.
    const unitPattern = /(\d+(?:\.\d+)?)\s*(lakh|lac|लाख|crore|करोड़|cr|thousand|हजार)\b/gi;
    const explicit = [...q.matchAll(unitPattern)];
    if (explicit.length) {
        const financialCue = /(?:project|investment|cost|budget|amount|loan|funding|subsidy|grant|paisa|paise|chahiye|need|wanted|assistance|परियोजना|निवेश|लागत|बजट|राशि|ऋण|लोन|सब्सिडी|पैसा|चाहिए)/i;
        const preferred = explicit.find(m => financialCue.test(q.slice(Math.max(0, m.index - 45), Math.min(q.length, m.index + m[0].length + 45))));
        const hit = preferred || explicit[explicit.length - 1];
        return convert(hit[1], hit[2]);
    }

    // 2) If no explicit unit exists, use a number close to a financial cue.
    const financialWindow = /(?:project|investment|cost|budget|amount|loan|funding|subsidy|grant|paisa|paise|chahiye|need|wanted|assistance|परियोजना|निवेश|लागत|बजट|राशि|ऋण|लोन|सब्सिडी|पैसा|चाहिए)\s*(?:is|hai|में|मे|of|for|around|about|ka|ki|ke|par)?\s*(\d+(?:\.\d+)?)/i;
    const afterCue = q.match(financialWindow);
    if (afterCue) return convert(afterCue[1]);

    // 3) Number immediately followed by a financial noun.
    const beforeCue = q.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|crore|cr|amount|budget|project|investment|loan|funding|subsidy|grant|paisa|paise|राशि|परियोजना|निवेश|बजट|लोन|सब्सिडी|पैसा)/i);
    if (beforeCue) return convert(beforeCue[1]);

    return null;
}

/**
 * Extracts an age from a text string.
 * @param {string} text The text to parse.
 * @returns {number|null} The extracted age or null.
 */
function extractAge(text) {
    if (text === null || text === undefined || String(text).trim() === '') return null;
    const q = String(text).trim();
    const patterns = [
        /(?:\bage\b|\bumar\b|\bmeri\s+umar\b|उम्र|आयु|\bmeri\s+age\b)\s*[:=-]?\s*(\d{1,3})/i,
        /(?:\bmy\s+age\b)\s*[:=-]?\s*(\d{1,3})/i,
        /(?:^|\s)(\d{1,3})\s*(?:years?|yrs?|year\s*old|yo|y\/o|saal|साल|वर्ष)(?:\s|$|[^\p{L}\p{N}])/iu,
        /(?:^|\s)(\d{1,3})\s*(?:साल|वर्ष)\s*(?:का|की|के|हूँ|है|हूं|hoon|hun|ka|ki|ke)?/iu
    ];
    for (const re of patterns) {
        const m = q.match(re);
        if (m) {
            const n = Number(m[1]);
            if (Number.isInteger(n) && n >= 0 && n <= 120) return n;
        }
    }
    return null;
}

/**
 * Extracts an amount associated with specific keywords from a text string.
 * If no keyword-associated amount is found, it falls back to a generic amount if provided.
 * @param {string} text The text to parse.
 * @param {Array<string>} keywords An array of keywords to look for (e.g., ['investment', 'निवेश']).
 * @param {number|null} fallbackAmount A generic amount to use if no keyword-specific amount is found.
 * @returns {number|null} The extracted amount in lakhs or null.
 */
function extractAmountWithKeywords(text, keywords, fallbackAmount = null) {
    if (!text || !Array.isArray(keywords) || keywords.length === 0) {
        return fallbackAmount;
    }

    const qLower = text.toLowerCase();

    for (const keyword of keywords) {
        // Regex to find an amount immediately preceding or following the keyword
        // It tries to capture the number and its unit (lakh, crore, thousand)
        const regex = new RegExp(
            `(\\d+(?:\\.\\d+)?)\\s*(lakh|lac|लाख|crore|करोड़|cr|thousand|हजार)?(?:\\s+\\w+){0,3}?\\s*(?:${keyword})|` + // Amount before keyword
            `(?:${keyword})(?:\\s+\\w+){0,3}?\\s*(\\d+(?:\\.\\d+)?)\\s*(lakh|lac|लाख|crore|करोड़|cr|thousand|हजार)?`, // Amount after keyword
            'i'
        );
        const match = qLower.match(regex);

        if (match) {
            // Determine which capture group has the amount and unit
            let amountStr = match[1] || match[3]; // Amount part
            let unitStr = match[2] || match[4];   // Unit part

            if (amountStr) {
                // Reconstruct the amount string with its unit for extractAmount
                const fullAmountString = `${amountStr} ${unitStr || ''}`;
                const extracted = extractAmount(fullAmountString);
                if (extracted !== null) {
                    return extracted;
                }
            }
        }
    }

    return fallbackAmount; // If no keyword-specific amount found, return the fallback
}

// 🔥 NEW: Generic and robust scheme alias resolver
function resolveSchemeAlias(queryLower, schemeAliases) {
    const potentialMatches = [];

    for (const [aliasKey, canonicalName] of Object.entries(schemeAliases)) {
        // Use word boundaries for more precise matching
        // Escape regex special characters in aliasKey
        const escapedAliasKey = aliasKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`\\b${escapedAliasKey.replace(/[-\\s]/g, '[-_\\s]?')}\\b`, 'i');
        
        if (regex.test(queryLower)) {
            potentialMatches.push({
                canonicalName: canonicalName,
                matchedAlias: aliasKey,
                score: aliasKey.length // Longer alias gets higher score
            });
        }
    }

    if (potentialMatches.length === 0) {
        return { type: 'NO_MATCH' };
    }

    // Sort by score (length of matched alias) in descending order
    potentialMatches.sort((a, b) => b.score - a.score);

    const topScore = potentialMatches[0].score;
    const topMatches = potentialMatches.filter(match => match.score === topScore);

    if (topMatches.length === 1) {
        // Unique best match
        return { type: 'UNIQUE_MATCH', canonicalName: topMatches[0].canonicalName };
    } else {
        // Ambiguous top matches
        return { type: 'AMBIGUOUS_MATCH', candidates: [...new Set(topMatches.map(m => m.canonicalName))] };
    }
}
/**
 * Detect language from text (Hindi or English)
 * @param {string} text - Input text
 * @returns {string} 'hi' if Hindi characters found, else 'en'
 */
function detectLanguage(text) {
    if (!text) return 'en';
    const value = String(text).normalize('NFKC').trim();
    // Devanagari is authoritative evidence for Hindi.
    if (/[\u0900-\u097F]/.test(value)) return 'hi';

    // Roman-Hindi/Hinglish support: language should not silently fall back to
    // English merely because the user typed Hindi with Latin characters.
    // These are linguistic cues only; they do not encode any scheme/business
    // rule. Keep the list conservative to avoid classifying ordinary English
    // scheme queries as Hindi.
    const romanHindiCue = /\b(?:hindi|hindii|me|mein|mujhe|mera|meri|mere|aap|apka|aapka|kaise|samjhaiye|samjhao|samjha|batao|bataiye|chahiye|kitna|kitni|kitne|kaunsi|kaun\s*si|kya|kyun|kyoki|hai|he|hain|hoon|hun|hu|mujh|iske|isme|iska|ke\s+liye|mere\s+liye|yojana|yojn[aá]|sarkari|सरकारी|pls|please)\b/i;
    const hits = (value.toLowerCase().match(romanHindiCue) || []).length;

    // Explicit language-selection phrases are sufficient on their own.
    if (/\b(?:hindi|hindi\s+me|hindi\s+mein|in\s+hindi|translate\s+(?:this|it)\s+(?:to|in)\s+hindi)\b/i.test(value)) return 'hi';
    if (hits >= 2) return 'hi';
    return 'en';
}

/**
 * Extracts user category (general/special) from text.
 * @param {string} text The text to parse.
 * @returns {string|null} 'special', 'general', or null if not found.
 */
function extractUserCategory(text) {
    const q = String(text).toLowerCase();
    const specialKeywords = ['special', 'sc', 'st', 'obc', 'women', 'mahila', 'minorities', 'ex-servicemen', 'transgender', 'differently-abled', 'विशेष', 'महिला', 'अल्पसंख्यक', 'विकलांग', 'पूर्व सैनिक'];
    if (specialKeywords.some(kw => q.includes(kw))) {
        return 'special';
    }
    if (q.includes('general') || q.includes('सामान्य')) {
        return 'general';
    }
    return null;
}

/**
 * Extracts location category (urban/rural/etc.) from text.
 * @param {string} text The text to parse.
 * @returns {string|null} The location category or null if not found.
 */
function extractLocationCategory(text) {
    const q = String(text).toLowerCase();
    if (q.includes('rural') || q.includes('ग्रामीण')) return 'rural';
    if (q.includes('urban') || q.includes('शहरी')) return 'urban';
    if (/(purvanchal|bundelkhand)/i.test(q)) return 'purvanchal_bundelkhand';
    if (/(madhyanchal|paschimanchal)/i.test(q)) return 'madhyanchal_paschimanchal';
    if (/(ghaziabad|gb nagar)/i.test(q)) return 'gb_nagar_ghaziabad';
    return null;
}

// Add other helper functions here if needed...

module.exports = {
    extractAmount,
    extractAge,
    resolveSchemeAlias,
    detectLanguage,
    extractUserCategory,
    extractLocationCategory,
    extractAmountWithKeywords, // Export the new helper
};
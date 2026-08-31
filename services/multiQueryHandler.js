// services/recommendationHandler.js
const { searchAndFilterSchemes } = require('./search');
const { getSearchConfig } = require('./searchConfig');

/**
 * Handles scheme recommendations based on the query.
 * Supports both normal recommendation and age-based recommendation.
 * @param {object} nluResult - The result from the query parser.
 * @param {string} lang - The language ('hi' or 'en').
 * @param {object} context - The conversation context.
 * @returns {Promise<object|null>} A recommendation response or null.
 */
async function handleRecommendation(nluResult, lang, context) {
    const entities = nluResult.entities || {};
    const allSchemes = context.allSchemes || [];

    // ====================================================
    // 🔥 AGE-BASED RECOMMENDATION (Data-Driven)
    // ====================================================
    if (entities.ask_age_based_recommendation) {
        const age = entities.age || null;

        // अगर उम्र नहीं मिली, तो पूछें
        if (age === null) {
            return {
                reply: lang === 'hi'
                    ? 'कृपया अपनी उम्र बताएँ ताकि मैं आपके लिए उपयुक्त योजनाएँ सुझा सकूँ।'
                    : 'Please tell me your age so I can suggest suitable schemes.',
                mode: 'age_required',
                score: 50
            };
        }

        // 🔥 Data-Driven Filter: सभी स्कीम्स में age_min और age_max चेक करें
        const matchedSchemes = allSchemes.filter(scheme => {
            const minAge = scheme.age_min !== undefined && scheme.age_min !== null ? Number(scheme.age_min) : null;
            const maxAge = scheme.age_max !== undefined && scheme.age_max !== null ? Number(scheme.age_max) : null;

            // अगर दोनों null हैं, तो इस स्कीम में उम्र की कोई बंदिश नहीं – इसे शामिल करें
            if (minAge === null && maxAge === null) {
                return true;
            }

            // अगर सिर्फ minAge है (maxAge null) – तो उम्र minAge से बड़ी या बराबर होनी चाहिए
            if (minAge !== null && maxAge === null) {
                return age >= minAge;
            }

            // अगर सिर्फ maxAge है (minAge null) – तो उम्र maxAge से छोटी या बराबर होनी चाहिए
            if (minAge === null && maxAge !== null) {
                return age <= maxAge;
            }

            // अगर दोनों हैं – तो उम्र दोनों के बीच में होनी चाहिए
            return age >= minAge && age <= maxAge;
        });

        // अगर कोई स्कीम नहीं मिली
        if (matchedSchemes.length === 0) {
            return {
                reply: lang === 'hi'
                    ? `आपकी उम्र **${age} वर्ष** है। मुझे इस उम्र के लिए कोई विशेष योजना नहीं मिली। कृपया बताएँ कि आप किस क्षेत्र (Manufacturing/Service/Handicraft/Textile) में काम करना चाहते हैं, ताकि मैं बेहतर सुझाव दे सकूँ।`
                    : `Your age is **${age} years**. I couldn't find any specific scheme for this age. Please tell me what sector (Manufacturing/Service/Handicraft/Textile) you are interested in, so I can suggest better.`,
                mode: 'no_recommendation',
                score: 30
            };
        }

        // 🔥 स्कीम्स मिलीं – उन्हें लिस्ट करें (Hardcoding से बचने के लिए)
        const schemeList = matchedSchemes.map(scheme => ({
            id: scheme.id || scheme.scheme_id || 'N/A',
            name: scheme.name || scheme.scheme_name || 'N/A',
            category: scheme.category || 'General'
        }));

        // अगर 1 से ज्यादा स्कीम्स हैं, तो उन्हें लिस्ट के रूप में दिखाएँ
        if (schemeList.length > 1) {
            return {
                component: 'SchemeCardList',
                title: lang === 'hi'
                    ? `आपकी उम्र **${age} वर्ष** के लिए उपयुक्त योजनाएँ:`
                    : `Schemes suitable for your age (${age} years):`,
                schemes: schemeList,
                mode: 'recommendation',
                score: 85
            };
        }

        // अगर सिर्फ एक स्कीम मिली, तो उसे Detail Card की तरह दिखाएँ
        const scheme = matchedSchemes[0];
        return {
            component: 'SchemeDetailCard',
            reply: lang === 'hi'
                ? `आपकी उम्र **${age} वर्ष** के लिए **${scheme.name}** उपयुक्त लगती है।`
                : `**${scheme.name}** seems suitable for your age (${age} years).`,
            data: {
                name: scheme.name,
                category: scheme.category,
                description: scheme.description || scheme.objective || '',
                eligibility: scheme.eligibility || [],
                benefits: scheme.benefits || [],
                maxLimit: scheme.max_limit || 'N/A',
                ageMin: scheme.age_min || 'N/A',
                ageMax: scheme.age_max || 'N/A',
                department: scheme.department || 'N/A',
                portal: scheme.official_portal || 'N/A'
            },
            mode: 'recommendation',
            score: 90
        };
    }

    // ====================================================
    // 🔍 NORMAL RECOMMENDATION SEARCH (पहले से मौजूद)
    // ====================================================
    const recommended = searchAndFilterSchemes(
        nluResult.query || nluResult.originalQuestion || '',
        allSchemes,
        { limit: getSearchConfig().multiSchemeLimit, minScore: 0 }
    );

    // Filter weak matches
    const filtered = recommended.filter(r => r.score >= 10);

    if (filtered.length === 0) {
        return null; // Let mainHandler fallback handle it
    }

    return {
        component: 'SchemeCardList',
        title: lang === 'hi'
            ? 'आपके लिए सुझाई गई योजनाएं:'
            : 'Recommended Schemes for You:',
        schemes: filtered.map(item => ({
            id: item.scheme.id || item.scheme.scheme_id || 'N/A',
            name: item.scheme.name || item.scheme.scheme_name || 'N/A',
            category: item.scheme.category || 'General'
        })),
        mode: 'recommendation',
        score: 90
    };
}

module.exports = { handleRecommendation };
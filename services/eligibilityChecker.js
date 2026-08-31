const helpers = require('../utils/helpers');

function safeNormalizeText(text) {
    if (helpers.normalizeText) {
        return helpers.normalizeText(text);
    }

    return String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\u0900-\u097f\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

const { extractAge, normalizeText } = require('../utils/helpers');

/**
 * Checks a user's eligibility for a specific scheme.
 * @param {object} nluResult - The result from the NLU service.
 * @param {object} scheme - The scheme object to check against.
 * @param {string} lang - The language ('hi' or 'en').
 * @returns {{isEligible: boolean, reply: string, mode: string}} An object with eligibility status and a formatted reply.
 */
function checkEligibility(nluResult, scheme, lang) {
    const entities = nluResult.entities || {};
    const queryText = safeNormalizeText(nluResult.originalQuestion || '');
    const question = nluResult.originalQuestion || '';

    let isEligible = true;
    const missingInfo = [];
    const checks = [];

    // --- Helper to get raw scheme data ---
    const rawScheme = scheme._raw || scheme;
    const getRaw = (key, defaultValue = null) => {
        // First check in the root of the raw scheme object
        if (rawScheme[key] !== undefined) return rawScheme[key];
        // Then check inside modules
        const eligModule = rawScheme.modules?.["2_eligibility_engine"]?.data?.rules || {};
        return eligModule[key] !== undefined ? eligModule[key] : defaultValue;
    };

    // 1. Age Check
    const userAge = entities.age ? parseInt(entities.age, 10) : extractAge(question);
    const minAge = getRaw('age_min') ? parseInt(getRaw('age_min'), 10) : null;
    const maxAge = getRaw('age_max') ? parseInt(getRaw('age_max'), 10) : null;

    if (minAge !== null || maxAge !== null) {
        const criteria = lang === 'hi' ? 'आयु' : 'Age';
        if (userAge !== null) {
            if (minAge !== null && userAge < minAge) {
                isEligible = false;
                checks.push({
                    criteria,
                    status: '❌',
                    reason: lang === 'hi' ? `आपकी उम्र (${userAge} वर्ष) न्यूनतम आवश्यकता (${minAge} वर्ष) से कम है।` : `Your age (${userAge} years) is below the minimum requirement (${minAge} years).`
                });
            } else if (maxAge !== null && userAge > maxAge) {
                isEligible = false;
                checks.push({
                    criteria,
                    status: '❌',
                    reason: lang === 'hi' ? `आपकी उम्र (${userAge} वर्ष) अधिकतम सीमा (${maxAge} वर्ष) से अधिक है।` : `Your age (${userAge} years) is above the maximum limit (${maxAge} years).`
                });
            } else {
                checks.push({
                    criteria,
                    status: '✅',
                    reason: lang === 'hi' ? `आपकी उम्र (${userAge} वर्ष) आयु सीमा (${minAge || 'N/A'}-${maxAge || 'N/A'} वर्ष) के भीतर है।` : `Your age (${userAge} years) is within the age limit (${minAge || 'N/A'}-${maxAge || 'N/A'} years).`
                });
            }
        } else {
            missingInfo.push(lang === 'hi' ? 'आपकी उम्र' : 'your age');
            checks.push({
                criteria,
                status: '❓',
                reason: lang === 'hi' ? `इस योजना के लिए आयु सीमा (${minAge || 'N/A'}-${maxAge || 'N/A'} वर्ष) है।` : `This scheme has an age limit of (${minAge || 'N/A'}-${maxAge || 'N/A'} years).`
            });
        }
    }

    // 2. Domicile Check (Residency)
    const eligibilityText = (Array.isArray(scheme.eligibility) ? scheme.eligibility.join(' ') : scheme.eligibility || '').toLowerCase();
    const requiresUPResident = eligibilityText.includes('resident of up') || eligibilityText.includes('domicile of up') || (scheme.government_level || '').toLowerCase().includes('state (up)');
    
    if (requiresUPResident) {
        const criteria = lang === 'hi' ? 'निवास' : 'Residency';
        const userLocation = (entities.location || '').toLowerCase();
        if (userLocation && userLocation !== 'up' && userLocation !== 'uttar pradesh') {
            isEligible = false;
            checks.push({
                criteria,
                status: '❌',
                reason: lang === 'hi' ? `यह योजना केवल उत्तर प्रदेश के निवासियों के लिए है, लेकिन आपने ${userLocation} का उल्लेख किया है।` : `This scheme is for UP residents, but you mentioned ${userLocation}.`
            });
        } else {
            checks.push({
                criteria,
                status: '✅',
                reason: lang === 'hi' ? 'यह योजना उत्तर प्रदेश के निवासियों के लिए है।' : 'This scheme is for residents of Uttar Pradesh.'
            });
        }
    }

    // 3. Business Type / Stage Check (Startup vs Existing)
    const businessType = entities.business_type || (queryText.includes('naya') || queryText.includes('start') ? 'startup' : null) || (queryText.includes('purana') || queryText.includes('existing') ? 'existing' : null);
    const schemeEligibilityText = safeNormalizeText(scheme.eligibility || '');
    const businessStageText = safeNormalizeText([
        rawScheme.eligibility, rawScheme.eligibility_hi, rawScheme.description, rawScheme.description_hi,
        rawScheme.objective, rawScheme.objective_why, rawScheme.benefits, rawScheme.benefits_hi,
        rawScheme.rejection_criteria
    ].map(x => Array.isArray(x) ? x.join(' ') : (x || '')).join(' '));

    if (businessType) {
        const criteria = lang === 'hi' ? 'व्यवसाय का चरण' : 'Business Stage';
        if (businessType === 'startup' && (schemeEligibilityText.includes('existing') || schemeEligibilityText.includes('3 years'))) {
            isEligible = false;
            checks.push({
                criteria, status: '❌',
                reason: lang === 'hi' ? `यह योजना मुख्य रूप से मौजूदा व्यवसायों के लिए है, लेकिन आप एक स्टार्टअप शुरू कर रहे हैं।` : `This scheme is primarily for existing businesses, but you are starting a startup.`
            });
        } else if (businessType === 'existing' && /new unit|new micro enterprise|new enterprise|setting up new/i.test(businessStageText)) {
             isEligible = false;
             checks.push({
                criteria, status: '❌',
                reason: lang === 'hi' ? `यह योजना नई इकाई/नए सूक्ष्म उद्यम की स्थापना के लिए है, जबकि आपका व्यवसाय पहले से मौजूद है।` : `This scheme is for setting up a new unit/new micro enterprise, while your business is already existing.`
            });
        } else {
            checks.push({
                criteria, status: '✅',
                reason: lang === 'hi' ? `आपका व्यवसाय चरण (${businessType}) योजना के लिए उपयुक्त लगता है।` : `Your business stage (${businessType}) seems suitable for the scheme.`
            });
        }
    }

    // 4. Profession/Industry Check
    const userProfession = entities.profession || entities.industry;
    if (userProfession) {
        const criteria = lang === 'hi' ? 'पेशा/उद्योग' : 'Profession/Industry';
        const schemeKeywords = safeNormalizeText(JSON.stringify(scheme.keywords) || '');
        const schemeName = safeNormalizeText(scheme.name || '');

        if (schemeKeywords.includes(userProfession) || schemeName.includes(userProfession)) {
             checks.push({
                criteria, status: '✅',
                reason: lang === 'hi' ? `आपका पेशा/उद्योग (${userProfession}) इस योजना से मेल खाता है।` : `Your profession/industry (${userProfession}) matches this scheme.`
            });
        } else {
            // This is a soft check, so we don't set isEligible to false, just a warning.
            checks.push({
                criteria, status: '❓',
                reason: lang === 'hi' ? `यह योजना विशेष रूप से '${userProfession}' के लिए नहीं हो सकती है। कृपया पात्रता विवरण ध्यान से पढ़ें।` : `This scheme may not be specifically for '${userProfession}'. Please read the eligibility details carefully.`
            });
        }
    }

    // --- Scoring ---
    let score = 0;
    if (missingInfo.length > 0) {
        score = 70; // Good confidence, but needs more info to be certain.
    } else {
        score = 95; // Very high confidence for a definitive check.
    }


    // Final Summary
    let summary;
    if (!isEligible) {
        summary = lang === 'hi'
            ? `❌ प्रदान की गई जानकारी के आधार पर, आप **${scheme.name}** के लिए पात्र **नहीं हैं**। ऊपर दी गई असंगति पहले ही पात्रता में बाधा डालती है।`
            : `❌ Based on the information provided, you are **not eligible** for **${scheme.name}** because at least one eligibility condition is not satisfied.`;
    } else if (missingInfo.length > 0) {
        summary = lang === 'hi'
            ? `आपकी पात्रता की पूरी तरह से जांच करने के लिए, कृपया निम्नलिखित जानकारी प्रदान करें: **${missingInfo.join(', ')}**।`
            : `To fully check your eligibility, please provide the following information: **${missingInfo.join(', ')}**.`;
    } else {
        summary = lang === 'hi'
            ? `✅ प्रदान की गई जानकारी के आधार पर, आप **${scheme.name}** के लिए पात्र **लगते हैं**।`
            : `✅ Based on the information provided, you **appear to be** eligible for **${scheme.name}**.`;
    }

    // Format the checks into a markdown table
    let table = '';
    if (checks.length > 0) {
        const header = lang === 'hi' ? '| मानदंड | स्थिति | विवरण |\n|:---|:---:|:---|\n' : '| Criteria | Status | Details |\n|:---|:---:|:---|\n';
        const rows = checks.map(c => `| ${c.criteria} | ${c.status} | ${c.reason} |`).join('\n');
        table = `\n**पात्रता जांच:**\n${header}${rows}`;
    }
    
    const finalReply = `${summary}${table}\n\n*यह एक प्रारंभिक जांच है। अंतिम पात्रता का निर्धारण विभाग द्वारा किया जाएगा।*`;

    return {
        isEligible,
        reply: finalReply,
        mode: 'eligibility_check',
        score: score
    };
}

module.exports = { checkEligibility };
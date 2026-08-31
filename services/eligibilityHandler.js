// services/eligibilityHandler.js

const { getAgeFromQuestion } = require('../utils/helpers');
const { searchScheme } = require('./search');

/**
 * Checks age eligibility for a given scheme.
 * @param {object} scheme - The scheme object.
 * @param {number} age - The user's age.
 * @param {string} lang - The language ('hi' or 'en').
 * @returns {{reply: string, mode: string}|null} A formatted reply or null.
 */
function checkAgeEligibility(scheme, age, lang) {
    if (age === null || !scheme) return null;

    const minAge = scheme.age_min;
    const maxAge = scheme.age_max;
    const schemeName = scheme.name;

    let reply = null;

    if (minAge !== null && maxAge !== null) {
        if (age >= minAge && age <= maxAge) {
            reply = lang === 'hi'
                ? `✅ हाँ, **${age} वर्ष** की आयु ${schemeName} के लिए पात्र है (आयु सीमा ${minAge}-${maxAge} वर्ष)।`
                : `✅ Yes, age **${age} years** is eligible for ${schemeName} (age limit ${minAge}-${maxAge} years).`;
        } else {
            reply = lang === 'hi'
                ? `❌ नहीं, **${age} वर्ष** की आयु ${schemeName} के लिए पात्र नहीं है (आयु सीमा ${minAge}-${maxAge} वर्ष)।`
                : `❌ No, age **${age} years** is not eligible for ${schemeName} (age limit ${minAge}-${maxAge} years).`;
        }
    } else if (minAge !== null) {
        if (age >= minAge) {
            reply = lang === 'hi'
                ? `✅ हाँ, **${age} वर्ष** की आयु वाला व्यक्ति ${schemeName} के लिए पात्र है (न्यूनतम आयु ${minAge} वर्ष)।`
                : `✅ Yes, a person aged **${age} years** is eligible for ${schemeName} (minimum age ${minAge}).`;
        } else {
            reply = lang === 'hi'
                ? `❌ नहीं, **${age} वर्ष** की आयु ${schemeName} के लिए पात्र नहीं है (न्यूनतम आयु ${minAge} वर्ष)।`
                : `❌ No, age **${age} years** is not eligible for ${schemeName} (minimum age ${minAge}).`;
        }
    }

    return reply ? { reply, mode: 'eligibility_check' } : null;
}

/**
 * Handles eligibility-related questions.
 * @param {string} question - The user's question.
 * @param {Array} allSchemes - Array of all schemes.
 * @param {string} lang - The language.
 * @returns {object|null} A reply object or null.
 */
async function handleEligibilityCheck(question, allSchemes, lang) {
    const qLower = question.toLowerCase();
    const eligibilityKeywords = ['eligible', 'पात्र', 'apply', 'ले सकता', 'सकते हैं', 'meri umar', 'मेरी उम्र'];

    if (!eligibilityKeywords.some(kw => qLower.includes(kw))) {
        return null;
    }

    const scheme = searchScheme(question, allSchemes);
    if (!scheme) {
        return null;
    }

    // 1. Check Age
    const age = getAgeFromQuestion(question);
    if (age !== null) {
        const ageResult = checkAgeEligibility(scheme, age, lang);
        if (ageResult) return ageResult;
    }

    // Can be expanded with more checks (education, location, etc.)
    return null;
}

module.exports = { handleEligibilityCheck };
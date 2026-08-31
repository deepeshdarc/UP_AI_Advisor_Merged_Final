const { searchScheme, transformScheme } = require('./search');
const { handleCalculation } = require('./calculator');
const helpers = require('../utils/helpers');

function safeExtractAmount(text) {
    if (helpers.extractAmount) return helpers.extractAmount(text);
    const match = String(text || '').match(/(\d+(?:\.\d+)?)/);
    return match ? parseFloat(match[1]) : null;
}

function buildStaticComparisonReply(items, lang, userName = '') {
    const fields = [
        { key: 'category', label_hi: 'श्रेणी', label_en: 'Category' },
        { key: 'objective', label_hi: 'मुख्य उद्देश्य', label_en: 'Main Objective' },
        { key: 'max_limit', label_hi: 'अधिकतम सीमा', label_en: 'Maximum Limit' },
        { key: 'ageMin', label_hi: 'न्यूनतम आयु', label_en: 'Min Age' },
        { key: 'ageMax', label_hi: 'अधिकतम आयु', label_en: 'Max Age' },
        { key: 'eligibility', label_hi: 'मुख्य पात्रता', label_en: 'Key Eligibility' },
        { key: 'loan_amount', label_hi: 'ऋण/वित्तीय सीमा', label_en: 'Loan / Funding Limit' },
        { key: 'subsidy_percentage', label_hi: 'सब्सिडी', label_en: 'Subsidy' },
        { key: 'central_assistance', label_hi: 'केंद्रीय सहायता', label_en: 'Central Assistance' },
        { key: 'required_documents', label_hi: 'दस्तावेज़', label_en: 'Documents' },
        { key: '_calculation', label_hi: 'गणना उपलब्धता', label_en: 'Calculation Availability' }
    ];
    const read = (raw, item, key) => {
        if (key === '_calculation') return raw.calculation ? (lang === 'hi' ? 'उपलब्ध' : 'Available') : (lang === 'hi' ? 'उपलब्ध नहीं' : 'Not available');
        if (key === 'ageMin') return raw.age_min ?? item.ageMin ?? 'N/A';
        if (key === 'ageMax') return raw.age_max ?? item.ageMax ?? 'N/A';
        return raw[key] ?? item[key] ?? 'N/A';
    };
    const short = v => {
        if (Array.isArray(v)) v = v.join('; ');
        v = String(v ?? 'N/A');
        return v.length > 100 ? v.slice(0, 97) + '...' : v;
    };
    const names = items.map(x => x.name || 'N/A');
    const title = lang === 'hi'
        ? `${userName ? userName + ' जी, ' : ''}${names.join(' बनाम ')}`
        : `${userName ? userName + ', ' : ''}${names.join(' vs ')}`;
    const rows = fields.map(f => {
        const values = items.map(item => short(read(item._raw || item, item, f.key)));
        return { feature: lang === 'hi' ? f.label_hi : f.label_en, values };
    });
    return {
        component: 'ComparisonTable', reply: lang === 'hi' ? `**${title}** की तुलना नीचे दी गई है।` : `Comparison of **${title}** is shown below.`,
        title, mode: 'comparison', items: items.map(x => ({ id: x.scheme_id || x.id, name: x.name })), rows
    };
}

function findSchemeExact(name, allSchemes) {
    if (!name || !Array.isArray(allSchemes)) return null;
    const lowerName = String(name).toLowerCase().trim();
    if (!lowerName) return null;
    let found = allSchemes.find(s => String(s.name || '').toLowerCase() === lowerName);
    if (found) return found;
    found = allSchemes.find(s => String(s.id || '').toLowerCase() === lowerName);
    if (found) return found;
    found = allSchemes.find(s => String(s.name_hi || '').toLowerCase() === lowerName);
    if (found) return found;
    found = allSchemes.find(s => Array.isArray(s.colloquial_searches) && s.colloquial_searches.some(c => String(c).toLowerCase() === lowerName));
    if (found) return found;
    found = allSchemes.find(s => Array.isArray(s.aliases || s.keywords) && (s.aliases || s.keywords).some(a => String(a).toLowerCase() === lowerName));
    return found || null;
}

function compactCalculation(result, lang) {
    if (!result) return lang === 'hi' ? 'इस योजना के लिए इस राशि पर गणना उपलब्ध नहीं हुई।' : 'No amount-based calculation was available for this scheme.';
    if (result.mode === 'clarification_needed') return result.reply;
    return result.reply || (lang === 'hi' ? 'गणना उपलब्ध है लेकिन परिणाम संदेश नहीं मिला।' : 'A calculation is available but no result message was returned.');
}

function inferBestFit(calculations, entities, question) {
    if (!calculations.length) return null;
    const q = String(question || '').toLowerCase();
    const amount = Number(entities.amount);
    const rural = /\brural\b|ग्रामीण/i.test(q);
    const general = /\bgeneral\b|सामान्य/i.test(q);
    const newBusiness = /\b(?:new|naya|nayi|start|startup|shuru)\b|नया|शुरू/i.test(q);
    const scored = calculations.map(x => {
        let score = 0;
        const raw = x.scheme || {};
        const txt = JSON.stringify(raw).toLowerCase();
        if (newBusiness && /new micro|new enterprise|new unit|नई\s+सूक्ष्म|नया\s+उद्यम/i.test(txt)) score += 2500;
        // Prefer a scheme whose canonical calculation rules explicitly contain
        // the requested rural/general profile. The rate itself is NEVER hardcoded;
        // it is read from the scheme's own JSON rule definition.
        if (rural && general && raw.calculation?.rules && Array.isArray(raw.calculation.rules)) {
            const ruleMatch = raw.calculation.rules.some(rule => {
                const condition = String(rule?.condition || '').toLowerCase();
                return /location_category\s*={2,3}\s*['"]rural['"]/i.test(condition)
                    && /user_category\s*={2,3}\s*['"]general['"]/i.test(condition);
            });
            if (ruleMatch) score += 1200;
        }
        if (Number.isFinite(amount) && raw.calculation) score += 500;
        if (/odop/.test(txt) && !/odop/.test(q)) score -= 200;
        return { ...x, score };
    }).sort((a, b) => b.score - a.score);
    return scored[0] || null;
}

async function handleComparison(nluResult, lang, context) {
    const { entities = {}, originalQuestion = '' } = nluResult || {};
    const compareNames = Array.isArray(entities.compare_entities) && entities.compare_entities.length >= 2
        ? entities.compare_entities.map(x => x?.name || x).filter(Boolean)
        : [entities.scheme1, entities.scheme2].filter(Boolean);
    if (compareNames.length < 2) return null;

    const source = (context.allSchemes || context.schemes || []).filter(r => !(r._isService || r.record_type === 'Service'));
    const resolved = [];
    const seen = new Set();
    for (const name of compareNames) {
        let raw = findSchemeExact(name, source);
        if (!raw) raw = searchScheme(name, source);
        if (!raw) continue;
        const id = String(raw.id || raw.scheme_id);
        if (seen.has(id)) continue;
        seen.add(id); resolved.push(raw);
    }
    if (resolved.length < 2) {
        return { reply: lang === 'hi' ? 'तुलना के लिए कम-से-कम दो योजनाएँ स्पष्ट रूप से नहीं मिलीं।' : 'I could not resolve at least two distinct schemes for comparison.', mode: 'comparison_error', score: 5 };
    }

    const amount = safeExtractAmount(originalQuestion);
    const calcResults = [];
    if (amount != null) {
        for (const raw of resolved) {
            const transformed = transformScheme(raw);
            const schemeEntities = {
                ...entities,
                entity_id: raw.id || raw.scheme_id,
                scheme_name: raw.name || raw.scheme_name,
                amount
            };
            const genericComparisonCalculation = /\b(?:calculate|calculation|compute)\b|\bगणना\b/i.test(originalQuestion)
                && !/\b(?:kitna|kitni|kitne|how much|paisa|percentage|percent|subsidy\s+kitni|loan\s+amount|contribution\s+kitna)\b|कितना|कितनी|कितने|कितना\s+पैसा|प्रतिशत/i.test(originalQuestion);
            const result = await handleCalculation({ originalQuestion, entities: schemeEntities }, lang, {
                ...(context || {}), activeScheme: transformed, forceAllOutputs: genericComparisonCalculation
            });
            calcResults.push({ scheme: raw, result });
        }

        const lines = [];
        const names = resolved.map(x => x.name || x.scheme_name).join(lang === 'hi' ? ' बनाम ' : ' vs ');
        lines.push(lang === 'hi'
            ? `## 📊 ${names} — ₹${amount} लाख प्रोजेक्ट की तुलना`
            : `## 📊 ${names} — comparison for a ₹${amount} Lakh project`);
        for (const item of calcResults) {
            lines.push(`### ${item.scheme.name || item.scheme.scheme_name}`);
            lines.push(compactCalculation(item.result, lang));
        }

        const best = inferBestFit(calcResults.map(x => ({ ...x.result, scheme: x.scheme })), entities, originalQuestion);
        if (best) {
            const bestName = best.scheme?.name || best.scheme?.scheme_name;
            lines.push(lang === 'hi'
                ? `### ✅ प्रारंभिक उपयुक्त विकल्प\nदिए गए profile और उपलब्ध नियमों के आधार पर **${bestName}** पहले जाँचने योग्य विकल्प दिखता है। अंतिम निर्णय पात्रता, बैंक/विभागीय स्वीकृति और योजना की शर्तों पर निर्भर करेगा।`
                : `### ✅ Initial fit\nBased on the stated profile and available rules, **${bestName}** appears to be the first option to check. Final suitability depends on eligibility, bank/department approval and scheme conditions.`);
        }
        return {
            reply: lines.join('\n\n'), mode: 'calculated_comparison', score: 100,
            schemeA: resolved[0], schemeB: resolved[1], comparedSchemes: resolved,
            calculations: calcResults.map(x => ({ schemeId: x.scheme.id, result: x.result }))
        };
    }

    const base = buildStaticComparisonReply(resolved.map(transformScheme), lang, context.userName);
    return {
        ...base, schemeA: resolved[0], schemeB: resolved[1], comparedSchemes: resolved,
        updatedContext: { activeEntities: resolved.map(r => ({ type: 'scheme', id: r.id || r.scheme_id })) }, score: 90
    };
}

module.exports = { handleComparison, findSchemeExact };

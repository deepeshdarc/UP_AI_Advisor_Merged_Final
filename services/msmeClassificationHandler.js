// services/msmeClassificationHandler.js
// Business classification thresholds are loaded from public/schemes.json
// so changing the knowledge-base rules changes runtime classification without
// changing this JavaScript module.

const { getBusinessRules } = require('./schemeData');

async function loadClassificationRules(forceRefresh = false) {
    const allRules = await getBusinessRules(forceRefresh);
    return allRules && allRules.msme_classification ? allRules.msme_classification : null;
}

function classifyMsme(amount, unit, query, rules, explicitMeasure = null) {
    const q = String(query || '').toLowerCase();
    const valueCrore = unit === 'lakh' ? amount / 100 : amount;
    const type = explicitMeasure || (/(investment|निवेश)/i.test(q) ? 'investment' : (rules.default_measure || 'turnover'));
    const bands = Array.isArray(rules.measures[type]) ? rules.measures[type] : [];

    let category = 'Outside MSME limit';
    for (const band of bands) {
        const max = Number(band.max);
        if (Number.isFinite(max) && valueCrore <= max) {
            category = String(band.category || category);
            break;
        }
    }

    return { category, type, valueCrore };
}

function classifyComposite(turnoverCrore, investmentCrore, rules) {
    const t = Number(turnoverCrore), i = Number(investmentCrore);
    if (!Number.isFinite(t) || !Number.isFinite(i)) return { category: null, reason: 'missing' };
    const turnoverBands = Array.isArray(rules?.measures?.turnover) ? rules.measures.turnover : [];
    const investmentBands = Array.isArray(rules?.measures?.investment) ? rules.measures.investment : [];
    const byCategory = new Map(investmentBands.map(b => [String(b.category), Number(b.max)]));
    for (const b of turnoverBands) {
        const category = String(b.category || '');
        const maxTurnover = Number(b.max);
        const maxInvestment = byCategory.get(category);
        if (category && Number.isFinite(maxTurnover) && Number.isFinite(maxInvestment) && i <= maxInvestment && t <= maxTurnover) {
            return { category, reason: 'both_criteria_within_band' };
        }
    }
    return { category: 'Outside MSME limit', reason: 'exceeds_medium' };
}

async function handleMsmeClassification(nluResult, lang) {
    const entities = nluResult?.entities || {};
    const turnover = entities.turnover_crore != null ? Number(entities.turnover_crore) : null;
    const investment = entities.investment_crore != null ? Number(entities.investment_crore) : null;

    const rules = await loadClassificationRules();
    if (!rules) {
        return {
            reply: lang === 'hi' ? 'MSME वर्गीकरण के वर्तमान नियम अभी उपलब्ध नहीं हैं।' : 'MSME classification rules are currently unavailable.',
            mode: 'error', score: 0
        };
    }

    // Composite classification: final MSME category is determined only when
    // both investment and turnover satisfy the same category's ceilings.
    if (turnover != null && investment != null) {
        const result = classifyComposite(turnover, investment, rules);
        const reply = lang === 'hi'
            ? `आपके **टर्नओवर ₹${turnover} करोड़** और **निवेश ₹${investment} करोड़** के आधार पर आपकी MSME श्रेणी **${result.category}** है। यह वर्गीकरण निवेश और टर्नओवर दोनों सीमाओं को ध्यान में रखकर किया गया है।\n\n**वर्तमान सीमाएँ:** Micro: निवेश ≤ ₹2.5 करोड़, टर्नओवर ≤ ₹10 करोड़; Small: निवेश ≤ ₹25 करोड़, टर्नओवर ≤ ₹100 करोड़; Medium: निवेश ≤ ₹125 करोड़, टर्नओवर ≤ ₹500 करोड़।`
            : `Based on **₹${turnover} crore turnover** and **₹${investment} crore investment**, your MSME category is **${result.category}**. Final classification uses both investment and turnover ceilings.\n\n**Current limits:** Micro ≤ ₹2.5 cr investment / ₹10 cr turnover; Small ≤ ₹25 cr / ₹100 cr; Medium ≤ ₹125 cr / ₹500 cr.`;
        return { reply, mode: 'msme_classification', score: 99 };
    }

    if (turnover != null) {
        const result = classifyMsme(turnover, 'crore', nluResult.originalQuestion || '', rules, 'turnover');
        let reply;
        if (result.category === 'Outside MSME limit') {
            reply = lang === 'hi'
                ? `₹${turnover} करोड़ टर्नओवर के आधार पर आपका व्यवसाय वर्तमान MSME टर्नओवर सीमा से बाहर है।`
                : `At ₹${turnover} crore turnover, the enterprise is outside the current MSME turnover ceiling.`;
        } else {
            const bandCeiling = result.category === 'Micro Enterprise' ? '₹10 करोड़ (Micro)' : result.category === 'Small Enterprise' ? '₹100 करोड़ (Small)' : '₹500 करोड़ (Medium)';
            reply = lang === 'hi'
                ? `₹${turnover} करोड़ टर्नओवर वर्तमान **${result.category} की ₹${result.category === 'Micro Enterprise' ? '10' : result.category === 'Small Enterprise' ? '100' : '500'} करोड़ turnover सीमा** के भीतर है, लेकिन **अंतिम MSME श्रेणी केवल टर्नओवर से तय नहीं होती**। निवेश की राशि भी देखनी होगी। ${turnover <= 10 ? 'यदि निवेश ₹2.5 करोड़ तक है तो यह Micro हो सकता है; निवेश अधिक होने पर अगली श्रेणी लागू हो सकती है।' : turnover <= 100 ? 'यदि निवेश ₹25 करोड़ तक है तो यह Small हो सकता है; निवेश ₹25 करोड़ से अधिक होने पर यह Medium हो सकता है, बशर्ते Medium की अन्य सीमाएँ पूरी हों।' : 'यह Medium की turnover ceiling के भीतर है; अंतिम श्रेणी के लिए निवेश ₹125 करोड़ तक होना चाहिए।'} इसलिए सही final category बताने के लिए अपना plant/machinery/equipment investment बताइए।`
                : `₹${turnover} crore turnover is within the current **${result.category} turnover ceiling (${bandCeiling})**, but the final MSME category is **not determined by turnover alone**. Investment also matters. ${turnover <= 10 ? 'With investment up to ₹2.5 crore it can be Micro.' : turnover <= 100 ? 'With investment up to ₹25 crore it can be Small; above ₹25 crore it may be Medium if the Medium limits are met.' : 'For a final Medium classification, investment must be within ₹125 crore.'} Please provide investment to determine the final category.`;
        }
        return { reply, mode: 'msme_classification', score: 99 };
    }

    if (investment != null) {
        const result = classifyMsme(investment, 'crore', nluResult.originalQuestion || '', rules, 'investment');
        const reply = lang === 'hi'
            ? `₹${investment} करोड़ निवेश के आधार पर यह **${result.category}** की निवेश-सीमा में आता है। लेकिन अंतिम MSME श्रेणी बताने के लिए टर्नओवर भी चाहिए, क्योंकि वर्गीकरण दोनों मानदंडों पर होता है।`
            : `At ₹${investment} crore investment, this falls within the **${result.category}** investment band. Final MSME classification also requires turnover because both criteria apply.`;
        return { reply, mode: 'msme_classification', score: 99 };
    }

    return {
        reply: lang === 'hi'
            ? 'कृपया अपना turnover और/या investment बताइए। सही MSME category बताने के लिए दोनों मानदंड सबसे उपयोगी हैं।'
            : 'Please provide turnover and/or investment. Both figures are needed for a definitive MSME category.',
        mode: 'msme_classification_help', score: 20
    };
}

module.exports = { handleMsmeClassification, classifyMsme, classifyComposite, loadClassificationRules };

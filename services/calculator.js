// services/calculator.js

const { searchScheme, transformScheme } = require('./search');
const { calculateDynamically } = require('./dynamicCalculator');

const helpers = require('../utils/helpers');
const fs = require('fs');
const path = require('path');

// Synchronous canonical-data fallback for the legacy/public helper contract.
// The main application still uses the async schemeData loader. This fallback
// keeps handleCalculation() usable directly without duplicating scheme rules.
let SYNC_CANONICAL_CACHE = null;
function loadCanonicalDataSync() {
    if (SYNC_CANONICAL_CACHE) return SYNC_CANONICAL_CACHE;

    const readArray = (filePath, key, markService = false) => {
        try {
            const json = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            const values = Array.isArray(json) ? json : (Array.isArray(json?.[key]) ? json[key] : []);
            return markService ? values.map(item => ({ ...item, _isService: true })) : values;
        } catch (err) {
            return [];
        }
    };

    const schemes = readArray(path.join(__dirname, '..', 'public', 'schemes.json'), 'schemes');
    const services = readArray(path.join(__dirname, '..', 'public', 'services.json'), 'services', true);
    SYNC_CANONICAL_CACHE = [...schemes, ...services];
    return SYNC_CANONICAL_CACHE;
}

// ================================================================
// Currency Formatter
// ================================================================
function formatRupeesFromLakhs(lakhs) {
    if (lakhs === null || lakhs === undefined || isNaN(lakhs)) {
        return '₹0';
    }

    const rupees = lakhs * 100000;

    return '₹' + rupees.toLocaleString('en-IN');
}


// ================================================================
// Wrapper for existing handleCalculation (backward compatibility)
// ================================================================
function handleCalculation(nluResult, lang, context = {}) {

    const question = nluResult.originalQuestion || '';
    const { activeScheme } = context;
    const suppliedSchemes = Array.isArray(context.allSchemes) ? context.allSchemes : [];
    // Direct callers/tests may omit the loaded catalog. Resolve the canonical
    // catalog from the same JSON source used by the application instead of
    // inventing a scheme-specific fallback.
    const allSchemes = suppliedSchemes.length ? suppliedSchemes : loadCanonicalDataSync();

    // 🔥 FIX: Pass all entities from nluResult directly into the context for the dynamic calculator.
    const persistedInputs = context.context?.calculationInputs || context.calculationInputs || {};
    const sanitizedEntities = { ...(nluResult.entities || {}) };
    // Specialized numeric inputs must be backed by their explicit semantic cue in
    // the current question. This prevents a generic `8 lakh investment` from being
    // silently interpreted as plant & machinery, and prevents `loan 6 lakh` from
    // becoming actual annual interest paid. Count fields such as employment and
    // participants are likewise never borrowed from an unrelated numeric entity.
    const params = {
        ...persistedInputs,
        ...sanitizedEntities,
        entities: { ...sanitizedEntities },
        // Preserve the most recent explicit amount while reusing prior validated inputs.
        amount: nluResult.entities?.project_cost ?? nluResult.entities?.amount ?? persistedInputs.amount ?? persistedInputs.project_cost,
        // Requested output is a semantic slot produced by the parser (for example
        // `subsidy` or `loan`). The dynamic engine uses it to dependency-slice the
        // calculation instead of assuming every declared output is requested.
        requestedOutput: nluResult.plan?.slots?.requested_output || nluResult.entities?.requested_output || persistedInputs.requestedOutput || persistedInputs.requested_output || null,
        forceAllOutputs: Boolean(context.forceAllOutputs),
        preserveMissingCalculationInputs: Array.isArray(context.context?.calculationMissingInputs)
            ? context.context.calculationMissingInputs.map(String)
            : []
    };

    let foundScheme = null; // To store the found scheme object

    // ✅ S6 PATCH: Prioritize explicit scheme in query, then fallback to active context.
    const explicit = nluResult.entities?.entity_id && Array.isArray(allSchemes) ? allSchemes.find(r => String((r._raw||r).id || (r._raw||r).scheme_id) === String(nluResult.entities.entity_id)) : null;
    const schemeFromQuery = explicit ? transformScheme(explicit._raw || explicit) : null;

    // Canonical binding: explicit entity wins only when it is actually named;
    // otherwise a session-active record wins. Global search is the final option
    // only for context-free calculation requests. This prevents a generic amount
    // such as `20 lakh` from jumping to a different scheme/policy.
    if (schemeFromQuery && schemeFromQuery._raw && schemeFromQuery._raw.calculation) {
        foundScheme = schemeFromQuery;
    } else if (activeScheme) {
        const activeRaw = activeScheme._raw || activeScheme;
        if (activeRaw && activeRaw.calculation) {
            foundScheme = activeScheme;
        }
    }

    if (!foundScheme && !explicit) {
        // Calculation routing must not let FAQ/concept/service records outrank
        // a data record that actually contains a calculation schema. This is
        // determined entirely from the active data, never by scheme IDs.
        const calculationCandidates = Array.isArray(allSchemes)
            ? allSchemes.filter(record => {
                const raw = record?._raw || record;
                return !!raw?.calculation;
            })
            : allSchemes;
        const searched = searchScheme(question, calculationCandidates);
        if (searched && searched._raw && searched._raw.calculation) foundScheme = searched;
    }

    // If the active/current calculation schema declares a project_cost_cr input,
    // a newly mentioned project amount must override a stale persisted value.
    // This is schema-driven and applies only to calculations that actually use
    // a project-cost input; ordinary loan/amount calculations are unaffected.
    if (foundScheme) {
        const calculation = foundScheme._raw?.calculation || foundScheme.calculation;
        const hasProjectCostCrInput = Array.isArray(calculation?.inputs) &&
            calculation.inputs.some(input => String((input && input.name) || input || '') === 'project_cost_cr');

        if (hasProjectCostCrInput) {
            const explicitProjectCost = nluResult.entities?.project_cost_cr;
            const explicitAmount = nluResult.entities?.project_cost;
            const parsedAmount = helpers.extractAmount?.(question);
            const parsedAmountValue = typeof parsedAmount === 'object' ? parsedAmount?.amount : parsedAmount;

            if (explicitProjectCost != null && Number.isFinite(Number(explicitProjectCost))) {
                params.project_cost_cr = Number(explicitProjectCost);
            } else if (explicitAmount != null && Number.isFinite(Number(explicitAmount))) {
                params.project_cost_cr = Number(explicitAmount) / 100;
            } else if (parsedAmountValue != null && Number.isFinite(Number(parsedAmountValue))) {
                params.project_cost_cr = Number(parsedAmountValue) / 100;
            }
        }
    }

    // If no calculable scheme was found, prefer structured data-backed information
    // (for example loan_amount/max_limit) over a misleading calculation error.
    if (!foundScheme) {
        const candidate = explicit || (activeScheme && !explicit ? activeScheme : null) || null;
        const raw = candidate ? (candidate._raw || candidate) : null;
        const loanLike = /\b(?:loan|loan amount|kitna loan|kitni loan)\b|ऋण|लोन|कितना लोन/i.test(question);
        if (raw && loanLike && (raw.loan_amount || raw.funding_amount || raw.max_limit || raw.loan_limit)) {
            const name = lang === 'hi' && raw.name_hi ? raw.name_hi : raw.name;
            const loan = raw.loan_amount || raw.funding_amount || raw.max_limit || raw.loan_limit;
            const categories = Array.isArray(raw.benefits) ? raw.benefits.filter(x => /shishu|kishor|tarun|loan|ऋण/i.test(String(x))) : [];
            let reply = lang === 'hi' ? `**${name}** के ऋण की उपलब्ध सीमा:\n\n${loan}` : `Loan information for **${name}**:\n\n${loan}`;
            if (categories.length) reply += `\n\n${categories.map(x => `• ${x}`).join('\n')}`;
            return { reply, mode: 'info_get', scheme: raw, updatedContext: { activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id } } };
        }
        return {
            reply: lang === 'hi' ? 'मुझे इस प्रश्न के लिए कोई उपयुक्त गणना नियम नहीं मिला।' : 'I couldn\'t find a calculable scheme for this query.',
            mode: 'info_get'
        };
    }
    
    let calculationResult = null;

    if (foundScheme) {
        const calc = foundScheme._raw?.calculation || foundScheme.calculation;
        for (const input0 of (calc?.inputs || [])) {
            const input = typeof input0 === 'string' ? { name: input0 } : input0;
            const name = String(input?.name || '');
            const q = question;
            if (/plant_machinery_investment/i.test(name) && !/(?:plant\s*(?:&|and)?\s*machinery|plant\s+machinery|p\s*&\s*m|मशीनरी|प्लांट)/i.test(q)) {
                delete params.entities.plant_machinery_investment;
                delete params.plant_machinery_investment;
            }
            if (/annual_interest_paid/i.test(name) && !/(?:annual\s+interest|interest\s+paid|actual\s+interest|वार्षिक\s*ब्याज|भुगतान\s*किया(?:\s+गया)?\s*ब्याज)/i.test(q)) {
                delete params.entities.annual_interest_paid;
                delete params.annual_interest_paid;
            }
            if ((String(input.unit || '').toLowerCase() === 'count' || /employment|employees|participants|jobs|beneficiaries/i.test(name)) &&
                !/(?:participants?|employment|employees?|jobs?|staff|workers?|प्रतिभाग(?:ी|ियों)?|रोजगार|कर्मचारी|कामगार)/i.test(q)) {
                delete params.entities[name];
                delete params[name];
            }
        }
    }

    // 🔥 NEW LOGIC: Try dynamic calculation first if the resolved scheme has a
    // canonical calculation property. getSchemeData() returns transformed records
    // where `calculation` may live directly on the object (without `_raw`), while
    // some callers provide a raw record under `_raw`. Support both shapes so the
    // calculation wrapper and the main application use the same canonical rules.
    const calculationSource = foundScheme?._raw || foundScheme;
    if (calculationSource?.calculation) {
        calculationResult = calculateDynamically(calculationSource, question, lang, params);
    }

    if (!calculationResult) {
        return {
            reply: lang === 'hi' 
                ? 'आपके दिए गए विवरण के लिए कोई उपयुक्त गणना नियम नहीं मिला।'
                : 'No suitable calculation rule was found for the details you provided.',
            mode: 'info_get'
        };
    }
    
    // Add scheme name to calculationResult
    if (calculationResult.reply) {
        // The dynamic calculator's template now includes the name. No need to prepend.
    }
    return {
        ...calculationResult,
        scheme: foundScheme._raw || foundScheme,
        updatedContext: {
            activeEntity: { type: 'scheme', id: (foundScheme._raw || foundScheme).id || (foundScheme._raw || foundScheme).scheme_id },
            activeEntities: null,
            calculationInputs: params
        }
    };
}

module.exports = { 
    handleCalculation,
};
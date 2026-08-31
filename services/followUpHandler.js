// services/followUpHandler.js
const helpers = require('../utils/helpers');
const { rankRecommendations, recommendationFit } = require('./recommendationHandler');

// Data-driven rules for resolving follow-up intents.
// Uses safe, word-boundary regex to prevent false positives.
const FOLLOW_UP_RULES = [
    { intent: 'ASK_PORTAL', regex: /\b(?:portal|official portal|website|url)\b|पोर्टल|वेबसाइट/i },
    { intent: 'LIST_DOCUMENTS', regex: /\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाणपत्र/i },
    { intent: 'CHECK_ELIGIBILITY', regex: /\b(eligibility|eligible|पात्र|पात्रता)\b/i },
    { intent: 'ASK_PROCESS', regex: /\b(apply|application|आवेदन|अप्लाई|process|प्रक्रिया)\b/i },
    { intent: 'LIST_DOCUMENTS', regex: /\b(documents|document|दस्तावेज़|कागजात)\b/i },
    { intent: 'INFO_GET', regex: /\b(interest|ब्याज)\b/i },
    { intent: 'INFO_GET', regex: /\b(details|detail|और बताओ|जानकारी)\b/i },
    { intent: 'CALCULATE', regex: /\b(calculate|calculation|गणना|कितना मिलेगा|contribution|subsidy|सब्सिडी|loan|लोन|paisa|पैसा)\b/i }
];

/**
 * Augments a weak NLU result using conversational context.
 * This function does NOT build a response. It enriches the NLU object
 * so the mainHandler can route it correctly.
 *
 * @param {object} nluResult - The original, weak NLU result from queryParser.
 * @param {string} lang - The language code.
 * @param {object} context - The full conversational context.
 * @returns {object|null} An augmented NLU object or null if no follow-up is detected.
 */

function allRecordsSafeLookup(candidate, schemes, services) {
    if (!candidate || !candidate.id) return null;
    const id = String(candidate.id);
    return [...(schemes || []), ...(services || [])].find(r => String(r.id || r.scheme_id || r.service_id) === id) || null;
}

function normaliseCalculationInputValue(value) {
    return String(value ?? '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function escapeRegExp(value) {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function bilingualEnumAliases(raw) {
    const value = normaliseCalculationInputValue(raw);
    const map = {
        urban: ['शहरी'],
        rural: ['ग्रामीण'],
        general: ['सामान्य'],
        special: ['विशेष'],
        manufacturing: ['विनिर्माण', 'निर्माण'],
        service: ['सेवा']
    };
    return [String(raw), ...(map[value] || [])];
}

function getCalculationEnumValues(calculation, inputName) {
    const values = new Set();
    const target = escapeRegExp(inputName);

    for (const rule of (calculation?.rules || [])) {
        const condition = String(rule?.condition || '');
        const re = new RegExp(
            `${target}\\s*(?:===|==|!=|!==)\\s*['\"]([^'\"]+)['\"]`,
            'gi'
        );
        let match;
        while ((match = re.exec(condition))) {
            values.add(String(match[1]));
        }
    }

    return [...values];
}

/**
 * Generic, JSON-driven extraction of a currently mentioned calculation input.
 * It reads only the active record's declared calculation inputs/rules.
 * No scheme-specific names are hardcoded here.
 */
function extractActiveCalculationInputs(question, activeRecord) {
    const calculation = activeRecord?.calculation;
    if (!calculation || !Array.isArray(calculation.inputs)) return {};

    const q = normaliseCalculationInputValue(question);
    if (!q) return {};

    const result = {};

    for (const inputDef0 of calculation.inputs) {
        const inputDef = typeof inputDef0 === 'string'
            ? { name: inputDef0, type: 'string' }
            : inputDef0;

        if (!inputDef?.name || inputDef.type !== 'string') continue;

        const values = getCalculationEnumValues(calculation, inputDef.name);
        if (!values.length) continue;

        const matches = values
            .map(raw => {
                const variants = bilingualEnumAliases(raw);
                for (const variant of variants) {
                    const value = normaliseCalculationInputValue(variant);
                    if (!value) continue;
                    const pattern = value.length <= 3
                        ? new RegExp(`(?:^|\s|[^a-z0-9\u0900-\u097f])${escapeRegExp(value)}(?:$|\s|[^a-z0-9\u0900-\u097f])`, 'i')
                        : null;
                    const hit = pattern ? pattern.test(q) : q.includes(value);
                    if (hit) return { raw, score: value.length };
                }
                return null;
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score);

        if (matches.length) {
            result[inputDef.name] = matches[0].raw;
        }
    }

    return result;
}

function hasActiveCalculationInputMention(question, activeRecord) {
    return Object.keys(extractActiveCalculationInputs(question, activeRecord)).length > 0;
}

async function handleFollowUp(nluResult, lang, context) {
    // Destructure the separated datasets from the context
    const { schemes, services } = context;

    const question = nluResult.originalQuestion.toLowerCase();

    const sessionContext = context.context || {};
    const activeEntity = sessionContext.activeEntity;
    const activeEntities = sessionContext.activeEntities; // Plural for lists/comparisons
    const recommendationCandidates = sessionContext.recommendationCandidates || activeEntities;

    let targetSchemeId = null;

    // Recommendation refinement: when the previous turn produced a list of
    // JSON-backed candidate schemes and the user now supplies a discriminator
    // such as budget, sector, category or age, refine only inside that saved
    // candidate set. Never fall back to a global search for the continuation.
    if (!activeEntity && Array.isArray(recommendationCandidates) && recommendationCandidates.length > 0) {
        const candidateRecords = recommendationCandidates
            .map(c => allRecordsSafeLookup(c, schemes, services))
            .filter(Boolean)
            .filter(r => !(r._isService || r.record_type === 'Service'));
        const hasDiscriminator = Boolean(
            nluResult.entities?.amount != null ||
            nluResult.entities?.project_cost != null ||
            nluResult.entities?.sector ||
            nluResult.entities?.user_category ||
            Number.isFinite(Number(nluResult.entities?.age)) ||
            /\b(?:lakh|lac|crore|budget|project|manufacturing|service|sector|category|sc|st|obc|woman|women|age|उम्र|लाख|करोड़|विनिर्माण|सेवा|श्रेणी)\b/i.test(question)
        );
        if (hasDiscriminator && candidateRecords.length) {
            const viable = candidateRecords.map(raw => {
                const fit = recommendationFit(raw, nluResult.entities || {}, question);
                return { raw, fit, score: fit.score };
            }).filter(x => Number.isFinite(x.fit.score) && x.fit.score > -5000)
              .sort((a, b) => b.score - a.score);
            const top = viable[0]?.raw;
            const second = viable[1]?.raw;
            const topScore = viable[0]?.score ?? -Infinity;
            const secondScore = viable[1]?.score ?? -Infinity;
            // Select only when the refined evidence clearly separates one
            // candidate. Otherwise preserve the narrowed list and ask the user
            // to choose rather than guessing.
            const clearlyPreferred = Boolean(top) && (!second || topScore - secondScore >= 900);
            const refined = viable.map(x => ({ type: 'scheme', id: x.raw.id || x.raw.scheme_id }));
            if (clearlyPreferred) {
                targetSchemeId = String(top.id || top.scheme_id);
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: targetSchemeId,
                    scheme_id: targetSchemeId,
                    scheme_name: top.name,
                    record_type: 'Scheme',
                    entityResolutionSource: 'recommendation_refinement',
                    contextInherited: true
                };
            } else if (refined.length > 1) {
                nluResult.intent = 'AMBIGUOUS_SCHEME_MATCH';
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    ambiguous_candidates: viable.slice(0, 6).map(x => x.raw.name),
                    ambiguous_candidate_records: viable.slice(0, 6).map(x => ({ id: x.raw.id || x.raw.scheme_id, name: x.raw.name, type: 'scheme' })),
                    recommendationCandidates: refined
                };
                sessionContext.recommendationCandidates = refined;
                nluResult.updatedContext = { recommendationCandidates: refined, activeEntities: refined, pendingClarification: { kind: 'entity_selection', candidates: refined.map(x => ({ id: x.id, name: viable.find(v => String(v.raw.id || v.raw.scheme_id) === String(x.id))?.raw.name, type: 'scheme' })), createdFrom: String(question || '').trim() } };
            }
        }
    }

    // --- Relative Reference Resolution (e.g., "the first one") ---
    const firstRegex = /\b(first|pehle|pahle|पहली|पहले)\b/i;
    const secondRegex = /\b(second|doosre|dusre|दूसरी|दूसरे)\b/i;

    if (
        firstRegex.test(question) &&
        Array.isArray(activeEntities) &&
        activeEntities.length > 0
    ) {
        targetSchemeId = activeEntities[0].id;
    } else if (
        secondRegex.test(question) &&
        Array.isArray(activeEntities) &&
        activeEntities.length > 1
    ) {
        targetSchemeId = activeEntities[1].id;
    }

    // If no relative reference, use the single active entity from Patch 5A
    if (!targetSchemeId && activeEntity && activeEntity.id) {
        targetSchemeId = activeEntity.id;
    }

    // 1. Proceed only if there is an active entity in context.
    if (!targetSchemeId) {
        return null;
    }

    // 2. Find the active record from the correct dataset based on type.
    let activeRecord = null;
    if (activeEntity.type === 'service') {
        activeRecord = services.find(s => (s.id || s.service_id) === targetSchemeId);
    } else { // Default to 'scheme'
        activeRecord = schemes.find(s => (s.id || s.scheme_id) === targetSchemeId);
    }

    if (!activeRecord) {
        return null;
    }

    // 3. Context Switch Detection:
    // If the query explicitly mentions a different scheme, abort.
    // This part needs the combined list for alias resolution.
    const allRecords = [...schemes, ...services];

    // Resolve an explicit context switch directly from the canonical JSON
    // identity/alias fields. This avoids letting a generic word such as
    // `subsidy` keep the conversation on the previous scheme when the user has
    // explicitly named another record (e.g. `MUDRA`).
    const genericIdentity = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','subsidy','grant','benefit','project','investment','manufacturing','registration','portal','process','documents','document','kya','hai','he','ka','ke','ki','mein','me','iske','liiye','liye','is','it','this','that','what','who','how','why','which','official','milega','milta','milti','chahiye','kitna','kitni','general','special','urban','rural','category','location','area','क्षेत्र','स्थान','शहरी','ग्रामीण','सामान्य','विशेष','श्रेणी']);
    const queryNorm = String(question || '').toLowerCase().normalize('NFKC');
    const explicitCandidates = allRecords.filter(r => {
        const vals = [r.id, r.short_name, r.name, r.name_hi,
            ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])].filter(Boolean);
        return vals.some(v => {
            const a = String(v).toLowerCase().normalize('NFKC').trim();
            const tokens = a.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
            const distinctive = tokens.filter(t => t.length >= 4 && !genericIdentity.has(t));
            return distinctive.length > 0 && a.length >= 4 && queryNorm.includes(a);
        });
    });
    let explicitJsonRecord = explicitCandidates.length === 1 ? explicitCandidates[0] : null;

    // Fuzzy context-switch identity: compare user tokens only against
    // distinctive JSON identity tokens. This handles typos such as `mudrra`
    // and `regitration` without introducing hardcoded scheme knowledge.
    if (!explicitJsonRecord) {
        const distance = (a, b) => {
            const dp = Array.from({length: b.length + 1}, (_, i) => i);
            for (let i = 1; i <= a.length; i++) {
                let prev = dp[0]; dp[0] = i;
                for (let j = 1; j <= b.length; j++) {
                    const old = dp[j];
                    dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
                    prev = old;
                }
            }
            return dp[b.length];
        };
        const qTokens = queryNorm.split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 5);
        const fuzzyCandidates = [];
        for (const r of allRecords) {
            const vals = [r.id, r.short_name, r.name, r.name_hi,
                ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])].filter(Boolean);
            const identityTokens = vals.flatMap(v => String(v).toLowerCase().normalize('NFKC').split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 5 && !genericIdentity.has(t)));
            let bestRatio = 1;
            for (const qt of qTokens) {
                for (const it of identityTokens) {
                    const ratio = distance(qt, it) / Math.max(qt.length, it.length);
                    if (ratio < bestRatio) bestRatio = ratio;
                }
            }
            if (bestRatio <= 0.25) fuzzyCandidates.push({r, ratio:bestRatio});
        }
        fuzzyCandidates.sort((a,b)=>a.ratio-b.ratio);
        if (fuzzyCandidates.length && (fuzzyCandidates.length === 1 || fuzzyCandidates[0].ratio < (fuzzyCandidates[1]?.ratio ?? 1) * 0.8)) {
            explicitJsonRecord = fuzzyCandidates[0].r;
        }
    }
    const explicitSchemeResult = helpers.resolveSchemeAlias(question, allRecords);
    
    if (explicitJsonRecord && String(explicitJsonRecord.id || explicitJsonRecord.scheme_id) !== String(targetSchemeId)) {
        return null;
    }

    if (explicitSchemeResult.type === 'UNIQUE_MATCH') {
        // Find the ID of the explicitly mentioned scheme
        const explicitScheme = context.allSchemes.find(
            s => s.name === explicitSchemeResult.canonicalName
        );

        // If the explicitly mentioned scheme is different
        // from our context target, abort follow-up.
        if (
            explicitScheme &&
            (explicitScheme.id || explicitScheme.scheme_id) !== targetSchemeId
        ) {
            return null;
        }
    }

    // 4. Data-driven continuation for state updates. If the user supplies a
    // numeric amount, sector, category, or age while an active record has a
    // calculation/eligibility model, keep the conversation bound to that record.
    const hasActiveModel = Boolean(activeRecord.calculation || activeRecord.eligibility || activeRecord.eligibility_rules);
    const savedCalculationInputs = sessionContext.calculationInputs || {};
    const amountMentioned = helpers.extractAmount(question);
    const sectorMentioned = /\b(?:manufacturing|service|powerloom|handloom|textile|garment)\b|विनिर्माण|सेवा|पावरलूम|हथकरघा|कपड़ा/i.test(question);

    // Location/category/sector inputs are derived from the active JSON
    // calculation schema itself. This keeps field extraction dynamic: the
    // handler does not hardcode a scheme, only recognizes values declared by
    // the active record's calculation rules.
    const calcInputNames = Array.isArray(activeRecord.calculation?.inputs)
        ? activeRecord.calculation.inputs.map(i => String(i?.name || '').toLowerCase())
        : [];
    const calculationFieldInputs = extractActiveCalculationInputs(question, activeRecord);
    const categoryMentioned = Boolean(
        nluResult.entities?.user_category ||
        Object.keys(calculationFieldInputs).some(k => /category|class|group|type/.test(String(k).toLowerCase()))
    );
    const ageMentioned = Number.isFinite(Number(nluResult.entities?.age));
    const locationInputName = calcInputNames.find(n => /location|area|region/.test(n));
    const locationMentioned = Boolean(locationInputName && /\b(?:urban|rural)\b|शहरी|ग्रामीण/i.test(question));
    const derivedLocation = locationMentioned
        ? (/\b(?:rural)\b|ग्रामीण/i.test(question) ? 'rural' : 'urban')
        : null;
    const calculationInputMentioned = Object.keys(calculationFieldInputs).length > 0;
    const priorCalculationActive = Object.keys(savedCalculationInputs).some(k => savedCalculationInputs[k] != null);
    if (hasActiveModel && (amountMentioned != null || sectorMentioned || categoryMentioned || ageMentioned || locationMentioned || calculationInputMentioned)) {
        const shouldCalculate = Boolean(amountMentioned != null || sectorMentioned || categoryMentioned || locationMentioned || calculationInputMentioned || (priorCalculationActive && !ageMentioned));
        const currentAmountValue =
            typeof amountMentioned === 'number'
                ? amountMentioned
                : amountMentioned?.amount;

        const activeCalculationInputNames = new Set(
            Array.isArray(activeRecord.calculation?.inputs)
                ? activeRecord.calculation.inputs.map(input =>
                    String(input?.name || input || '')
                )
                : []
        );

        const currentProjectCostCr =
            activeCalculationInputNames.has('project_cost_cr') &&
            currentAmountValue != null &&
            Number.isFinite(Number(currentAmountValue))
                ? Number(currentAmountValue) / 100
                : null;

        // Merge persisted/calculated context first, then current-turn inputs.
        // If the current question supplies a new amount for a declared
        // project_cost_cr field, explicitly overwrite any stale value carried
        // by the previous NLU/context turn.
        const mergedCalculationInputs = {
            ...savedCalculationInputs,
            ...calculationFieldInputs,
            ...nluResult.entities,
            ...(currentProjectCostCr != null
                ? { project_cost_cr: currentProjectCostCr }
                : {})
        };

        const augmented = {
            intent: shouldCalculate ? 'CALCULATE' : 'CHECK_ELIGIBILITY',
            entities: {
                ...mergedCalculationInputs,
                amount: currentAmountValue ?? nluResult.entities?.amount ?? savedCalculationInputs.amount ?? savedCalculationInputs.project_cost,
                project_cost: currentAmountValue ?? nluResult.entities?.project_cost ?? savedCalculationInputs.project_cost ?? savedCalculationInputs.amount,
                amount_unit: nluResult.entities?.amount_unit || (typeof amountMentioned === 'object' ? amountMentioned?.unit : nluResult.entities?.amount_unit) || savedCalculationInputs.amount_unit,
                ...(currentProjectCostCr != null ? { project_cost_cr: currentProjectCostCr } : {}),
                ...(locationInputName && derivedLocation ? { [locationInputName]: derivedLocation, location_category: derivedLocation } : {}),
                scheme_name: activeRecord.name,
                entity_id: activeRecord.id || activeRecord.scheme_id,
                scheme_id: activeRecord.id || activeRecord.scheme_id,
                record_type: activeEntity.type || (activeRecord.record_type === 'Service' ? 'service' : 'scheme'),
                contextInherited: true
            },
            updatedContext: {
                calculationInputs: mergedCalculationInputs,
                activeEntity: {
                    type: activeEntity.type || (activeRecord.record_type === 'Service' ? 'service' : 'scheme'),
                    id: activeRecord.id || activeRecord.scheme_id
                }
            }
        };
        return augmented;
    }

    // Plan-level intent is stronger than generic lexical cues. This prevents
    // a short follow-up such as `eligibility?` from falling into the calculation
    // rule merely because the active record has a calculation model.
    const plannedIntents = Array.isArray(nluResult.plan?.intents) ? nluResult.plan.intents.map(String) : [];
    const requestedOutput = String(nluResult.plan?.slots?.requested_output || '').toLowerCase();
    if (plannedIntents.includes('CHECK_ELIGIBILITY') || /eligibility|eligible|पात्रता|पात्र/i.test(requestedOutput)) {
        return {
            intent: 'CHECK_ELIGIBILITY',
            entities: {
                ...(nluResult.entities || {}),
                scheme_name: activeRecord.name,
                entity_id: activeRecord.id || activeRecord.scheme_id,
                scheme_id: activeRecord.id || activeRecord.scheme_id,
                record_type: activeEntity.type || (activeRecord.record_type === 'Service' ? 'service' : 'scheme'),
                contextInherited: true
            }
        };
    }

    // 5. Check if the query contains any follow-up keywords using safe regex.
    for (const rule of FOLLOW_UP_RULES) {
        if (rule.regex.test(question)) {
            console.log(
                `[FollowUpHandler] Resolved follow-up. Keyword matched: "${rule.regex}", Active Entity: "${activeRecord.name}"`
            );

            // 5. Augment the NLU result with context.
            const augmentedResult = {
                intent: rule.intent,
                entities: {
                    ...nluResult.entities, // Carry over any entities from original parse (e.g., amount)
                    scheme_name: activeRecord.name,
                    entity_id: activeRecord.id || activeRecord.scheme_id,
                    scheme_id: activeRecord.id || activeRecord.scheme_id,
                    record_type: activeEntity.type || (activeRecord.record_type === 'Service' ? 'service' : 'scheme')
                }
            };

            // Special handling for calculation follow-ups
            if (rule.intent === 'CALCULATE') {
                const amountData = helpers.extractAmount(question);
                const hasCalculationModel = Boolean(activeRecord.calculation);
                if (amountData) {
                    augmentedResult.entities.amount = amountData.amount;
                    augmentedResult.entities.amount_unit = amountData.unit;
                } else if (!hasCalculationModel && (activeRecord.loan_amount || activeRecord.max_limit || activeRecord.funding_amount)) {
                    // Data-backed loan information is not a failed calculation.
                    augmentedResult.intent = 'INFO_GET';
                    augmentedResult.intentSource = 'structured_loan_field';
                } else {
                    augmentedResult.intent = 'INFO_GET';
                }
            }

            return augmentedResult;
        }
    }

    return null; // No matching follow-up rule found.
}

module.exports = { handleFollowUp, extractActiveCalculationInputs, hasActiveCalculationInputMention };

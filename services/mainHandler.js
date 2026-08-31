const { getSearchConfig } = require('./searchConfig');
// services/mainHandler.js[cite: 4]
const helpers = require('../utils/helpers');
const { handleConceptDefinition, searchRecord } = require('./conceptHandler');
const { parseQuery } = require('./queryParser');
const { handleDicQuery, findDistrict, findDistrictFromQuestion, isOdopDistrictProductQuery, handleOdopDistrictProductQuery, isDistrictApplicationQuery, handleDistrictApplicationQuery } = require('./districtHandler');
const { handleFollowUp, hasActiveCalculationInputMention } = require('./followUpHandler');
const { getSchemes, getServices, getSchemeData } = require('./schemeData');
const { handleCalculation } = require('./calculator');
const { handleComparison } = require('./comparisonHandler');
const { handleRecommendation, recommendationFit, rankRecommendations, rankExpansionAlternatives } = require('./recommendationHandler');
const { checkEligibility } = require('./eligibilityChecker');
const { handleChitChat } = require('./chitChatHandler');
const { searchScheme, searchAndFilterSchemes } = require('./search');
const { handleMsmeClassification } = require('./msmeClassificationHandler');
const { understandQuestion } = require('./questionUnderstanding');
const { buildDetailedSchemeResponse, buildDetailedServiceResponse, buildRequestedFieldResponse, buildPortalResponse } = require('./responseBuilders');
const { enforceSourceAuthority } = require('./sourceAuthorityGate');
const { getProcessDefinition } = require('./processTemplateService');
const { extractDeclaredCalculationInputs, normalize: normalizeSemanticInput } = require('./semanticInputContract');
const { handleOfficialDepartmentQuery } = require('./officialDirectoryHandler');
const { handleOfficialResourceQuery } = require('./officialResourceHandler');


// Shared registry-family normalization used by runtime identity/family guards.
// This is matching-only; it does not assign scheme IDs or alter canonical names.
function normalizeFamilyVariants(value='') {
    return String(value || '').normalize('NFKC').toLowerCase()
        .replace(/\bmukhya[- ]?mantri\b/gi, 'mukhyamantri')
        .replace(/\bmukhmantri\b/gi, 'mukhyamantri')
        .replace(/\bmukhyamantrii\b/gi, 'mukhyamantri')
        .replace(/\bmukhyamantry\b/gi, 'mukhyamantri')
        .replace(/\bmulkha[- ]?mantri\b/gi, 'mukhyamantri')
        .replace(/मुख्य\s*मंत्री/g, 'मुख्यमंत्री')
        .replace(/\s+/g, ' ')
        .trim();
}

// Llama AI 4-Layer Bridges (Layer 3 & Layer 4)
const { verifyEvidenceWithAI } = require('./localLlamaService');

function buildProcessFlowResponse(raw, lang, updatedContext = {}) {
    const definition = getProcessDefinition(raw, lang);
    const title = raw.name_hi || raw.name || raw.scheme_name || raw.title || (lang === 'hi' ? 'आवेदन प्रक्रिया' : 'Application Process');
    const steps = Array.isArray(definition.steps) ? definition.steps.filter(Boolean) : [];
    const portal = definition.source || raw.official_portal || raw.application_portal || raw.go_link || null;
    const type = definition.type || 'general_guidance';
    const typeLabel = type === 'scheme_specific'
        ? (lang === 'hi' ? 'योजना-विशिष्ट प्रक्रिया' : 'Scheme-specific process')
        : type === 'portal_guided'
            ? (lang === 'hi' ? 'पोर्टल-आधारित मार्गदर्शन' : 'Portal-guided process')
            : (lang === 'hi' ? 'सामान्य आवेदन मार्गदर्शन' : 'General application guidance');
    const disclaimer = definition.isExact ? '' : (lang === 'hi'
        ? 'नोट: उपलब्ध सत्यापित डेटा में योजना-विशिष्ट step-by-step प्रक्रिया नहीं मिली, इसलिए नीचे reusable/portal-guided guidance दी गई है। आधिकारिक portal पर वर्तमान निर्देश जाँचें।'
        : 'Note: verified scheme-specific step-by-step instructions are not present, so reusable/portal-guided guidance is shown. Check the official portal for current instructions.');
    const body = steps.map((x, i) => `${i + 1}. ${x}`).join('\n');
    return {
        reply: lang === 'hi' ? `**${title}** की प्रक्रिया:\n\n${body}${disclaimer ? `\n\n${disclaimer}` : ''}` : `Process for **${title}**:\n\n${body}${disclaimer ? `\n\n${disclaimer}` : ''}`,
        mode: 'process', component: 'ProcessFlow',
        data: { title, steps, portal, processSource: definition.source || null, processType: type, processTypeLabel: typeLabel, verified: definition.verified, templateId: definition.templateId, exact: definition.isExact, disclaimer },
        score: definition.isExact ? 98 : 92,
        scheme: raw,
        updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null }
    };
}


// Phase 2D: Execute a validated multi-intent plan before legacy single-intent
// fast paths can collapse it into a documents/concept/process response.
// This helper is registry-driven: all factual content still comes from the
// resolved canonical record and existing handlers/calculator/process resolver.
function normalizeMultiIntentExecutionPlan(intents) {
    const priority = new Map([
        ['CHECK_ELIGIBILITY', 10],
        ['INFO_GET', 20],
        ['CALCULATE', 30],
        ['ASK_INTEREST', 40],
        ['LIST_DOCUMENTS', 50],
        ['ASK_PORTAL', 60],
        ['ASK_PROCESS', 70]
    ]);
    const seen = new Set();
    return (Array.isArray(intents) ? intents : [])
        .filter(x => typeof x === 'string' && x.trim())
        .map(x => x.trim())
        .filter(x => {
            if (seen.has(x)) return false;
            seen.add(x);
            return true;
        })
        .sort((a, b) => (priority.get(a) ?? 999) - (priority.get(b) ?? 999));
}

function buildPartialCalculationNote(raw, lang) {
    const benefitText = lang === 'hi'
        ? (Array.isArray(raw?.benefits_hi) ? raw.benefits_hi : [raw?.benefits_hi]).filter(Boolean)
        : (Array.isArray(raw?.benefits) ? raw.benefits : [raw?.benefits]).filter(Boolean);
    if (!benefitText.length) return '';
    const keywords = /margin|subsid|contribution|state|spv|loan|funding|मार्जिन|सब्सिडी|योगदान|राज्य|एसपीवी|ऋण|फंडिंग/i;
    const relevant = benefitText.filter(x => keywords.test(String(x))).slice(0, 4);
    if (!relevant.length) return '';
    return lang === 'hi'
        ? `**उपलब्ध नियम:**\n\n${relevant.map(x => `• ${x}`).join('\n')}`
        : `**Available rule:**\n\n${relevant.map(x => `• ${x}`).join('\n')}`;
}

function hasNumericSchemaInputCue(record, question) {
    const raw = record?._raw || record;
    const calc = raw?.calculation;
    if (!calc || !Array.isArray(calc.inputs)) return false;
    const q = String(question || '').toLowerCase().normalize('NFKC');
    const hasNumber = /\b\d+(?:[.,]\d+)?\b/.test(q);
    if (!hasNumber) return false;
    return calc.inputs.some(input0 => {
        const input = typeof input0 === 'string' ? { name: input0 } : input0;
        if (!input?.name) return false;
        const tokens = [input.name, input.label_hi, input.label_en]
            .filter(Boolean)
            .flatMap(v => String(v).toLowerCase().replace(/[_-]+/g, ' ').split(/\s+/).filter(Boolean));
        return tokens.some(token => token.length >= 3 && q.includes(token));
    });
}

function detectExplicitComparisonRequest(question, nluResult) {
    const q = String(question || '');
    const indicator = /\b(?:vs|v\/s|versus|compare|comparison|difference|fark|better)\b|\b(?:aur|ya)\b|तुलना|अंतर|फर्क|बनाम|के बीच|कौन\s+बेहतर/i.test(q);
    if (!indicator) return false;
    const entities = nluResult?.entities || {};
    const compareEntities = Array.isArray(entities.compare_entities) ? entities.compare_entities : [];
    const namedPairs = [entities.scheme1, entities.scheme2].filter(Boolean);
    return compareEntities.length >= 2 || namedPairs.length >= 2;
}

async function executeValidatedMultiIntentPlan(nluResult, question, lang, context, updatedContext) {
    if (!nluResult?.plan?.multiIntent || nluResult?.entities?.compare_entities) return null;

    const resolvedId = nluResult.entities?.entity_id || context.context?.activeEntity?.id;
    if (!resolvedId) return null;

    const raw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(resolvedId));
    if (!raw) return null;

    const plan = normalizeMultiIntentExecutionPlan(nluResult.plan.intents);
    if (plan.length < 2) return null;

    const parts = [];
    const calculationClarifications = [];
    const calculationResults = [];
    const recordName = raw.name_hi || raw.name || raw.scheme_name || raw.title || 'यह योजना/सेवा';
    const addPart = text => {
        const value = String(text || '').trim();
        if (value && !parts.includes(value)) parts.push(value);
    };

    for (const intent of plan) {
        if (intent === 'CHECK_ELIGIBILITY') {
            const result = await checkEligibility(nluResult, raw._raw || raw, lang);
            addPart(result?.reply);
        } else if (intent === 'INFO_GET') {
            const result = raw._isService || raw.record_type === 'Service'
                ? buildDetailedServiceResponse(raw, lang)
                : buildDetailedSchemeResponse(raw, lang);
            addPart(result?.reply);
        } else if (intent === 'CALCULATE') {
            const result = await handleCalculation(nluResult, lang, {
                ...context,
                activeScheme: context.activeScheme || (raw._isService ? null : raw)
            });
            if (result?.mode === 'clarification_needed' || result?.missingInputs?.length) {
                calculationClarifications.push(result);
                const ruleNote = buildPartialCalculationNote(raw, lang);
                addPart(ruleNote ? `${ruleNote}

${result.reply}` : result.reply);
            } else if (result?.reply) {
                calculationResults.push(result);
                addPart(result.reply);
            }
        } else if (intent === 'ASK_INTEREST') {
            const result = buildRequestedFieldResponse(raw, 'interest rate', lang);
            addPart(result?.reply || (lang === 'hi'
                ? `**${recordName}** के लिए ब्याज दर की जानकारी वर्तमान डेटा में उपलब्ध नहीं है।`
                : `Interest-rate information for **${recordName}** is not available in the current data.`));
        } else if (intent === 'LIST_DOCUMENTS') {
            const docs = raw.required_documents || raw.documents_required || raw.documents;
            if (Array.isArray(docs) && docs.length) {
                addPart(lang === 'hi'
                    ? `**${recordName}** के लिए आवश्यक दस्तावेज़:\n\n${docs.map(x => `• ${x}`).join('\n')}`
                    : `Required documents for **${recordName}**:\n\n${docs.map(x => `• ${x}`).join('\n')}`);
            } else if (docs && String(docs).trim()) {
                addPart(lang === 'hi'
                    ? `**${recordName}** के लिए आवश्यक दस्तावेज़:\n\n• ${docs}`
                    : `Required documents for **${recordName}**:\n\n• ${docs}`);
            } else {
                addPart(lang === 'hi'
                    ? 'वर्तमान डेटा में इस योजना/सेवा के आवश्यक दस्तावेज़ उपलब्ध नहीं हैं।'
                    : 'Required document information is not available in the current data.');
            }
        } else if (intent === 'ASK_PORTAL') {
            const result = buildRequestedFieldResponse(raw, 'official portal', lang);
            addPart(result?.reply || (lang === 'hi'
                ? 'इस रिकॉर्ड में आधिकारिक पोर्टल की जानकारी उपलब्ध नहीं है।'
                : 'The official portal is not available in the current record.'));
        } else if (intent === 'ASK_PROCESS') {
            const result = buildProcessFlowResponse(raw, lang, updatedContext);
            addPart(result?.reply);
        }
    }

    if (parts.length < 2) return null;

    return {
        reply: parts.join('\n\n---\n\n'),
        mode: 'multi_intent',
        intents: plan,
        querySlots: nluResult.plan.slots,
        scheme: raw,
        score: 100,
        partialCalculation: calculationClarifications.length > 0,
        calculationMissingInputs: [...new Set(calculationClarifications.flatMap(x => x.missingInputs || []))],
        updatedContext: {
            ...updatedContext,
            activeEntity: {
                type: raw._isService || raw.record_type === 'Service' ? 'service' : 'scheme',
                id: raw.id || raw.scheme_id
            }
        }
    };
}


// ============================================================
// 🧠 100% ORIGINAL GOLDEN LOGIC PIPELINE (UNTOUCHED LAYER 2)
// ============================================================
async function originalMainHandler(question, lang, context = {}) {
    // PHASE 2: Load separated datasets
    if (!context.schemes || !context.services) {
        const [schemes, services] = await Promise.all([
            getSchemes(),
            getServices()
        ]);
        context.schemes = schemes;
        context.services = services;
        context.allSchemes = [...schemes, ...services]; // For backward compatibility in some modules
    }

    // Canonical active-record hydration: once the session has selected an
    // entity, every follow-up/calculation path receives the exact JSON record.
    // This is dynamic and never names a scheme in code.
    if (!context.activeScheme && context.context?.activeEntity?.id) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === activeId);
        if (activeRecord && !(activeRecord._isService || activeRecord.record_type === 'Service')) {
            context.activeScheme = activeRecord;
        }
    }

    // ============================================================
    // 🔥 STEP 1: Parse query and handle immediate profile updates
    // ============================================================
    const hadPendingClarification = Boolean(context.context?.pendingClarification);
    let updatedContext = {};

    // F9 FINAL URL IDENTITY GATE
    // ------------------------------------------------------------
    // A URL may contain words that accidentally resemble searchable
    // records. URL text itself is NEVER treated as scheme/service
    // identity.
    //
    // Only an identity explicitly present in the non-URL portion of
    // the current user question can authorize entity resolution.
    //
    // Examples:
    //   "Visit the official portal: https://www.kviconline.gov.in"
    //       => NO entity
    //
    //   "https://www.kviconline.gov.in"
    //       => NO entity
    //
    //   "PMEGP official portal: https://www.kviconline.gov.in"
    //       => PMEGP remains resolvable
    // ------------------------------------------------------------
    const f9FinalUrlPresent = /https?:\/\/[^\s<>()]+/i.test(String(question || ''));

    if (f9FinalUrlPresent) {
        const f9FinalQuestionText = String(question || '')
            .normalize('NFKC');

        const f9FinalWithoutUrls = f9FinalQuestionText
            .replace(/https?:\/\/[^\s<>()]+/gi, ' ')
            .replace(/[()[\\]{}.,:;!?]/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();

        const f9FinalNormalizeIdentity = value => String(value || '')
            .normalize('NFKC')
            .toLowerCase()
            .replace(/[_-]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();

        const f9FinalGeneric = new Set([
            'visit','the','official','portal','website','url','link',
            'please','see','this','that','is','at','on','from','to',
            'for','me','mein','par','pe','site','open','go','check',
            'official portal','official website','official url'
        ]);

        const f9FinalIdentityValues = (context.allSchemes || [])
            .flatMap(r => [
                r?.id,
                r?.short_name,
                r?.name,
                r?.name_hi,
                ...(Array.isArray(r?.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r?.typo_variants) ? r.typo_variants : [])
            ])
            .filter(Boolean)
            .map(f9FinalNormalizeIdentity)
            .filter(v => v && v.length >= 3);

        const f9FinalExplicitIdentity = f9FinalIdentityValues.some(identity => {
            if (f9FinalGeneric.has(identity)) return false;

            // Exact multi-word identity.
            if (f9FinalWithoutUrls.includes(identity)) return true;

            // Explicit short/acronym/ID identity.
            const tokens = identity.split(/\s+/).filter(Boolean);
            if (tokens.length === 1 && identity.length >= 4) {
                return f9FinalWithoutUrls
                    .split(/\s+/)
                    .filter(Boolean)
                    .includes(identity);
            }

            return false;
        });

        if (!f9FinalExplicitIdentity) {
            return {
                reply: lang === 'hi'
                    ? 'इस URL से किसी विशिष्ट योजना या सेवा की पहचान नहीं हो रही है। कृपया योजना/सेवा का नाम बताइए।'
                    : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
                mode: 'clarification_needed',
                score: 100,
                grounded: false,
                sourceAuthority: 'non-factual/system response',
                updatedContext: {}
            };
        }
    }

    const questionUnderstanding = context.context?.questionUnderstanding || await understandQuestion(
        question,
        context.allSchemes || [...context.schemes, ...context.services],
        context.context || {},
        { useAI: String(process.env.AI_ENABLED || '').toLowerCase() === 'true' && process.env.QUESTION_UNDERSTANDING_AI !== 'false' }
    );
    context.context = { ...(context.context || {}), questionUnderstanding };

    // Generic knowledge-boundary gate: do not let weak fuzzy entity resolution
    // turn unrelated general-knowledge questions into scheme/service answers.
    // Explicit canonical scheme identity and exact concept-definition identity
    // remain allowed, so legitimate advisor questions are unaffected.
    const normalizeFamilyVariants = (value='') => String(value || '').normalize('NFKC')
        .replace(/\bmukhya[- ]?mantri\b/gi, 'mukhyamantri')
        .replace(/\bmukhmantri\b/gi, 'mukhyamantri')
        .replace(/\bmukhyamantrii\b/gi, 'mukhyamantri')
        .replace(/\bmukhyamantry\b/gi, 'mukhyamantri')
        .replace(/\bmulkha[- ]?mantri\b/gi, 'mukhyamantri')
        .replace(/मुख्य\s*मंत्री/g, 'मुख्यमंत्री');
    const boundaryQ = normalizeFamilyVariants(String(question || '').toLowerCase());
    const boundaryDefinition = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(boundaryQ);
    const boundaryActive = Boolean(context.context?.activeEntity?.id);
    const boundarySpecificExplicit = (() => {
        const q = boundaryQ.replace(/[_-]+/g, ' ');
        return (context.allSchemes || []).some(r => {
            const values = [r.id, r.name, r.name_hi, r.short_name,
                ...(Array.isArray(r.keywords) ? r.keywords : []),
                ...(Array.isArray(r.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : []),
                ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])
            ].filter(Boolean);
            const genericIdentityTokens = new Set(['prime','minister','government','india','scheme','yojana','policy','portal','process','service','loan','credit','finance','funding','business','project','official','current','special','general','category','urban','rural']);
            return values.some(v => {
                const a = String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
                if (!a || !q.includes(a)) return false;
                const tokens = a.split(/\s+/).filter(Boolean);
                if (tokens.length >= 2) {
                    const matched = tokens.filter(t => q.includes(t)).length;
                    return q.includes(a) || matched / tokens.length >= 0.75;
                }
                return a.length >= 3 && !genericIdentityTokens.has(a) && new RegExp(`(^|\\s)${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|\\s)`, 'i').test(q);
            });
        });
    })();
    const boundarySpecific = boundarySpecificExplicit || Boolean(context.context?.activeEntity?.id);
    const boundaryConceptExact = boundaryDefinition && (() => {
        const stripped = boundaryQ
            .replace(/\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b/gi, ' ')
            .replace(/क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/gi, ' ')
            .replace(/[?ØŸ.!,:;()\[\]{}]/g, ' ')
            .replace(/\b(?:please|scheme|yojana|policy|program|programme|कृपया|योजना|नीति|स्कीम)\b/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return (context.allSchemes || []).some(r => r?.service_subtype === 'concept_definition' && [
            r.id, r.name, r.name_hi, r.short_name,
            ...(Array.isArray(r.keywords) ? r.keywords : []),
            ...(Array.isArray(r.synonyms) ? r.synonyms : []),
            ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
            ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])
        ].filter(Boolean).some(v => {
            const a = String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
            return a.length >= 3 && stripped === a;
        }));
    })();
    const boundaryBusinessEvidence = /\b(?:msme|mse|udyam|odop|scheme|yojana|loan|credit|subsidy|grant|funding|finance|financing|project|enterprise|entrepreneur|business|manufacturing|service|artisan|weaver|cluster|cfc|pmegp|mudra|employment|export|handloom|textile|bank|dpr)\b|एमएसएमई|उद्यम|ओडीओपी|योजना|लोन|ऋण|सब्सिडी|अनुदान|वित्त|परियोजना|व्यवसाय|उद्यमी|कारीगर|बुनकर|क्लस्टर|निर्यात|हथकरघा|बैंक/i.test(boundaryQ);
    const boundaryCanonicalConceptIdentity = boundaryDefinition && (context.allSchemes || []).some(r => r?.service_subtype === 'concept_definition' && [r.id, r.name, r.name_hi, r.short_name].filter(Boolean).some(v => {
        const a = String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        if (a.length < 3) return false;
        const stripped = boundaryQ.replace(/\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota(?:\s+hai)?|ka\s+(?:kya\s+)?matlab)\b/gi, ' ').replace(/क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/gi, ' ').replace(/[?!.,:;()\[\]{}]/g, ' ').replace(/\s+/g, ' ').trim();
        return stripped === a || stripped.startsWith(a + ' ');
    }));
    const boundaryGenericRecommendation = !boundaryActive && !boundarySpecific && !boundaryBusinessEvidence && questionUnderstanding?.entities?.financingNeed === false && !questionUnderstanding?.entities?.purpose && !questionUnderstanding?.entities?.sector && ['RECOMMEND_SCHEME', 'INFO_GET', 'CHECK_ELIGIBILITY'].includes(String(questionUnderstanding?.intent || '').toUpperCase());
    const boundaryLooksLikeDicQuery = /(?:dic|district\s+industr(?:ies|y)\s+(?:centre|center|office)|jila\s+udyog\s+kendra|जिला\s*उद्योग\s*(?:केंद्र|कार्यालय))/i.test(String(question || ''));
    if (!boundaryLooksLikeDicQuery && !boundaryActive && !boundarySpecific && !boundaryCanonicalConceptIdentity && ((boundaryDefinition && !boundaryConceptExact) || boundaryGenericRecommendation)) {
        return {
            reply: lang === 'hi'
                ? 'मेरे उपलब्ध schemes.json और services.json डेटा में इस प्रश्न का सत्यापित उत्तर उपलब्ध नहीं है।'
                : 'A verified answer to this question is not available in my current schemes.json and services.json data.',
            mode: 'data_unavailable',
            score: 100,
            updatedContext: {}
        };
    }

    const nluResult = parseQuery(
        question,
        context.allSchemes || [...context.schemes, ...context.services],
        {},
        context.context || {}
    );
    nluResult.originalQuestion = question;

    // Last-mile advisor-bundle lock: a user who explicitly asks for the best
    // scheme plus actionable outputs (documents/subsidy/where to apply) should
    // never be downgraded to a generic scheme picker caused by shared words such
    // as `apply`. Re-read only generic intent cues here; canonical scheme names
    // remain authoritative because this block activates only when no entity was
    // explicitly resolved.
    {
        const qAdvisor = String(question || '');
        const advisorCue = /\b(?:mere\s+liye|for\s+me|best\s+scheme|best\s+schemes|suitable|recommend|documents?|subsidy|kahan\s+apply|where\s+to\s+apply|how\s+to\s+apply)\b|मेरे\s+लिए|सबसे\s+अच्छी|उपयुक्त|सुझाव|दस्तावेज|सब्सिडी|कहाँ\s+आवेदन|कहां\s+आवेदन|कहां\s+अप्लाई|कहाँ\s+अप्लाई/i.test(qAdvisor);
        const businessCue = /(?:\b(?:investment|project|business|enterprise|unit|start|starting|startup|textile|garment|handloom|powerloom|silk)\b|निवेश|परियोजना|व्यवसाय|उद्यम|इकाई|शुरू|टेक्सटाइल|वस्त्र|हैंडलूम|पावरलूम|रेशम)/i.test(qAdvisor) || nluResult.entities?.amount != null || nluResult.entities?.sector;
        const explicitCanonicalName = (context.allSchemes || []).some(r => {
            const candidates=[
                ['id',r.id],
                ['name',r.name],
                ['name_hi',r.name_hi],
                ['short_name',r.short_name]
            ].filter(([,v])=>v).map(([kind,v])=>({kind,value:String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim()})).filter(x=>x.value.length>=3);
            return candidates.some(({kind,value})=>{
                const wordCount=value.split(/\s+/).filter(Boolean).length;
                if(kind==='id') return wordCount===1 && qAdvisor.toLowerCase().split(/[^a-z0-9-]+/).includes(value);
                // A one-word short name such as `Textile` is a topic, not proof
                // that the user explicitly selected the whole policy/scheme.
                return wordCount>=2 && qAdvisor.toLowerCase().includes(value);
            });
        });
        const explicitSchemeCalculation = Boolean((nluResult.entities?.scheme_name || nluResult.entities?.entity_id) && /\b(?:calculate|calculation|compute|how\s+much|subsidy|grant|loan\s+amount|funding|contribution|share|percentage|rate|kitna|kitni|hissa|yogdan)\b|गणना|सब्सिडी|अनुदान|ऋण\s+राशि|फंडिंग|योगदान|हिस्सा|प्रतिशत|कितना|कितनी|राशि/i.test(qAdvisor));
        if (advisorCue && businessCue && !explicitSchemeCalculation && !explicitCanonicalName) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), advisor_bundle: true, recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), specific: true, advisorBundle: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.candidates;
            delete nluResult.entities.scheme_candidates;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }
    const parserIntentBeforeRuntimeRouting = String(nluResult.intent || '');

    // Current-turn ambiguity can be a genuinely new subject even when a prior
    // session entity exists. Treat that as a subject supersession event rather
    // than allowing old calculator/entity context to suppress clarification.
    // Evidence is entirely registry/parser-derived.
    const turnAmbiguousCandidateIds = new Set(
        Array.isArray(nluResult.entities?.ambiguous_candidate_records)
            ? nluResult.entities.ambiguous_candidate_records
                .map(c => String(c?.id || c?.scheme_id || ''))
                .filter(Boolean)
            : []
    );
    const turnActiveEntityId = context.context?.activeEntity?.id
        ? String(context.context.activeEntity.id)
        : null;
    const turnAmbiguityTopicEvidence = (() => {
        if (!turnActiveEntityId || turnAmbiguousCandidateIds.size <= 1 || turnAmbiguousCandidateIds.has(turnActiveEntityId)) {
            return false;
        }
        const generic = new Set([
            'scheme','yojana','policy','program','programme','service','loan','loans','credit','finance','funding',
            'subsidy','grant','assistance','benefit','benefits','project','investment','amount','cost','budget','money',
            'calculate','calculation','compute','kitna','kitni','paisa','milega','chahiye','what','how','which','this','that',
            'kya','hai','he','me','mein','isme','ismein','iske','liye','the','a','an','में','इसमें','इसके','लिए','कितना','कितनी','सब्सिडी','लोन','ऋण','राशि','गणना'
        ]);
        const qTokens = String(question || '').toLowerCase().normalize('NFKC')
            .split(/[^a-z0-9\u0900-\u097f]+/i)
            .filter(t => t.length >= 4 && !generic.has(t));
        if (!qTokens.length) return false;
        const candidateRecords = (context.allSchemes || []).filter(r => turnAmbiguousCandidateIds.has(String(r.id || r.scheme_id)));
        return candidateRecords.some(r => {
            const values = [
                r?.id, r?.short_name, r?.name, r?.name_hi,
                ...(Array.isArray(r?.keywords) ? r.keywords : []),
                ...(Array.isArray(r?.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r?.colloquial_searches) ? r.colloquial_searches : []),
                ...(Array.isArray(r?.hinglish_queries) ? r.hinglish_queries : []),
                ...(Array.isArray(r?.typo_variants) ? r.typo_variants : [])
            ].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC'));
            return values.some(v => qTokens.some(t => new RegExp(`(^|[^a-z0-9\u0900-\u097f])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9\u0900-\u097f]|$)`, 'i').test(v)));
        });
    })();
    const turnIsNewAmbiguousSubject = turnAmbiguityTopicEvidence;

    // Generic registry-declared numeric-input extraction for the actual golden
    // execution path. This is deliberately performed AFTER originalMainHandler's
    // own parse so the extracted fields are not lost on the second parse pass.
    // Values are converted into the exact units declared by the active
    // schemes.json/services.json calculation.inputs metadata.
    {
        const records = context.allSchemes || [];
        const activeId = context.context?.activeEntity?.id || nluResult.entities?.entity_id;
        const activeRecord = activeId
            ? records.find(r => String(r.id || r.scheme_id) === String(activeId))
            : null;
        if (activeRecord?.calculation?.inputs) {
            const declaredInputs = extractDeclaredCalculationInputs(question, activeRecord);
            if (Object.keys(declaredInputs).length) {
                nluResult.entities = { ...(nluResult.entities || {}), ...declaredInputs };
                nluResult.entities.semanticInputContract = 'registry-declared';
            }
        }
    }

    // Generic semantic-slot normalization for active calculations. This uses only
    // the current record's calculation.inputs metadata, so numeric facts are
    // classified from schemes.json/services.json rather than scheme-specific code.
    {
        const activeId = context.context?.activeEntity?.id || nluResult.entities?.entity_id;
        const activeRecord = activeId
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(activeId))
            : null;
        if (activeRecord?.calculation?.inputs) {
            const declaredInputs = extractDeclaredCalculationInputs(question, activeRecord);
            if (Object.keys(declaredInputs).length) {
                nluResult.entities = { ...(nluResult.entities || {}), ...declaredInputs };
                nluResult.entities.semanticInputContract = 'registry-declared';
            }
        }
    }


    // Calculation-input continuation has stronger evidence than broad family
    // ambiguity. If the active canonical record declares that the current turn
    // supplies one or more of its calculation inputs (e.g. `urban general`),
    // bind to that record now and prevent generic candidate/family routing from
    // replacing the conversation with another scheme. This is completely
    // schema-driven and does not name any particular scheme.
    let forceActiveCalculationContinuation = false;
    {
        const activeId = context.context?.activeEntity?.id || context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id;
        const activeRecord = activeId
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(activeId))
            : null;
        if (activeRecord?.calculation && hasActiveCalculationInputMention(question, activeRecord)) {
            forceActiveCalculationContinuation = true;
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeRecord.id || activeRecord.scheme_id,
                scheme_id: activeRecord.id || activeRecord.scheme_id,
                scheme_name: activeRecord.name,
                record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme',
                contextInherited: true,
                entityResolutionSource: 'active_calculation_input'
            };
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
            delete nluResult.entities.candidates;
            delete nluResult.entities.scheme_candidates;
            nluResult.intent = 'CALCULATE';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['CALCULATE'], multiIntent: false };
            context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;
        }
    }

    const registryFamilySafety = forceActiveCalculationContinuation
        ? null
        : (nluResult.entities?.advisor_bundle
            ? null
            : applyRegistryFamilySafety(question, nluResult, context, updatedContext, lang));
    if (registryFamilySafety) return registryFamilySafety;

    // Comparison ambiguity is a first-class clarification path. Once the parser
    // has identified an ambiguous generic comparison target (for example `ODOP`)
    // and retained any unambiguous target(s) (for example `PMEGP`), return the
    // candidate picker immediately so later single-entity heuristics cannot
    // swallow the comparison.
    if (nluResult.intent === 'AMBIGUOUS_COMPARISON_TARGET') {
        const groups = Array.isArray(nluResult.entities?.ambiguous_comparison_groups)
            ? nluResult.entities.ambiguous_comparison_groups.filter(g => Array.isArray(g?.candidates) && g.candidates.length > 1)
            : [];
        if (groups.length > 1) {
            const fixedEntities = Array.isArray(nluResult.entities?.comparison_fixed_entities)
                ? nluResult.entities.comparison_fixed_entities.slice(0, 2) : [];
            const pendingClarification = {
                kind: 'comparison_multi_selection',
                groups: groups.slice(0, 3).map(g => ({ key:g.key, label:g.label || g.key, candidates:g.candidates.slice(0, 6).map(c => ({id:c.id,name:c.name,type:c.type || 'scheme'})) })),
                fixedEntities,
                createdFrom: String(question || '').trim()
            };
            return {
                reply: lang === 'hi'
                    ? `तुलना के लिए एक से अधिक नाम स्पष्ट नहीं हैं। प्रत्येक नाम से अपनी योजना चुनें।`
                    : `More than one comparison name is ambiguous. Please choose one scheme for each side.`,
                mode: 'clarification_needed',
                candidates: groups[0].candidates.slice(0, 6).map(c => ({id:c.id,name:c.name,type:c.type || 'scheme'})),
                comparisonAmbiguity: true,
                comparisonMultiAmbiguity: true,
                comparisonGroups: pendingClarification.groups,
                comparisonFixedEntities: fixedEntities,
                score: 100,
                updatedContext: { ...(updatedContext || {}), activeEntity: null, pendingClarification }
            };
        }
        const candidateRecords = Array.isArray(nluResult.entities?.ambiguous_candidate_records)
            ? nluResult.entities.ambiguous_candidate_records
            : [];
        const candidates = candidateRecords.slice(0, 6).map(c => ({ id:c.id, name:c.name, type:c.type || 'scheme' }));
        const fixedEntities = Array.isArray(nluResult.entities?.comparison_fixed_entities)
            ? nluResult.entities.comparison_fixed_entities.slice(0, 2)
            : [];
        if (candidates.length > 1) {
            const pendingClarification = {
                kind: 'comparison_entity_selection',
                candidates,
                fixedEntities,
                createdFrom: String(question || '').trim()
            };
            const fixedNames = fixedEntities.map(x => x.name).filter(Boolean);
            return {
                reply: lang === 'hi'
                    ? `तुलना के लिए एक नाम स्पष्ट नहीं है। ${fixedNames.length ? `आप ${fixedNames.join(' और ')} के साथ इनमें से किस योजना की तुलना करना चाहते हैं?` : 'कृपया तुलना के लिए योजना चुनें।'}`
                    : `One comparison target is ambiguous. ${fixedNames.length ? `Which of these schemes do you want to compare with ${fixedNames.join(' and ')}?` : 'Please choose the comparison scheme.'}`,
                mode: 'clarification_needed',
                candidates,
                comparisonAmbiguity: true,
                comparisonFixedEntities: fixedEntities,
                score: 100,
                updatedContext: {
                    ...(updatedContext || {}),
                    activeEntity: null,
                    pendingClarification
                }
            };
        }
    }

    // Strong concrete-definition identity: when a definition-style query contains
    // the normalized name of exactly one concrete registry record, bind to that
    // record before generic concept routing. This keeps `ODOP margin money scheme
    // kya hai` on CREDIT-003 while still allowing true concept records such as
    // `TReDS kya hai` when no concrete owner exists.
    if (!nluResult.plan?.multiIntent && /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota(?:\s+hai)?|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ|उद्देश्य|लाभ|फायदा/i.test(String(question || ''))) {
        const qd = String(question || '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
            .replace(/\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota(?:\s+hai)?|ka\s+(?:kya\s+)?matlab)\b/gi, ' ')
            .replace(/क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/gi, ' ')
            .replace(/[?!.,:;()\[\]{}]/g, ' ')
            .replace(/\b(?:benefit|benefits|advantage|advantages|purpose|objective|कृपया|लाभ|फायदा|फायदे|उद्देश्य)\b/gi, ' ')
            .replace(/\b(?:please|please\s+tell|scheme|yojana|policy|program|programme|कृपया|योजना|नीति|स्कीम)\b/gi, ' ')
            .replace(/\s+/g, ' ').trim();
        const concreteHits = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition').flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(r.aliases || []), ...(r.synonyms || [])].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
            const candidates = new Set(vals);
            vals.forEach(v => {
                const stripped = v.replace(/(?:\s+\b(?:scheme|yojana|policy|programme|program|service)\b)+$/i, '').replace(/\s+/g, ' ').trim();
                if (stripped.length >= 3) candidates.add(stripped);
            });
            return [...candidates].filter(v => v.length >= 3 && v === qd).map(hit => ({ r, hit }));
        });
        const uniqueConcreteHits = [...new Map(concreteHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqueConcreteHits.length === 1) {
            const r = uniqueConcreteHits[0];
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'strong_concrete_definition' };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Deterministic leading-identity lock: if the question begins with a canonical
    // scheme/service identity (including a keyword/alias), bind the turn to that
    // record before financial cues are processed. Comparison questions are handled
    // immediately afterwards, so a leading member of a comparison remains safe.
    const leadingExplicitRecord = (() => {
        const q = String(question || '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const records = context.allSchemes || [];
        const isDefinitionLike = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|purpose|objective|benefit|benefits|advantage|advantages|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ|उद्देश्य|लाभ|फायदा|फायदे/i.test(q);
        const preResolvedConcreteId = nluResult.entities?.entityResolutionSource === 'strong_concrete_definition' ? nluResult.entities?.entity_id : null;
        if (preResolvedConcreteId) {
            const preResolvedConcrete = records.find(r => String(r.id || r.scheme_id) === String(preResolvedConcreteId));
            if (preResolvedConcrete) return preResolvedConcrete;
        }

        const definitionSubject = isDefinitionLike
            ? q
                .replace(/\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota(?:\s+hai)?|ka\s+(?:kya\s+)?matlab)\b/gi, ' ')
                .replace(/क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/gi, ' ')
                .replace(/[?!.,:;()\[\]{}]/g, ' ')
                .replace(/\b(?:benefit|benefits|advantage|advantages|purpose|objective|कृपया|लाभ|फायदा|फायदे|उद्देश्य)\b/gi, ' ')
                .replace(/\b(?:ka|ke|ki)\b/gi, ' ')
                .replace(/\b(?:please|please\s+tell|scheme|yojana|policy|program|programme|कृपया|योजना|नीति|स्कीम)\b/gi, ' ')
                .replace(/\s+/g, ' ').trim()
            : '';

        // A concrete scheme/service identity wins over a generic concept when
        // the same phrase appears inside a named record (e.g. `ODOP margin money
        // scheme kya hai`). Dedicated concept records are still used when there
        // is no equally strong concrete identity. All matches remain data-driven.
        if (isDefinitionLike && !nluResult.plan?.multiIntent && definitionSubject) {
            // Normalize common Roman-Hindi copula fragments that are not part of
            // the entity identity (`treds kya hota h` -> `treds`).
            const normalizedDefinitionSubject = definitionSubject
                .replace(/\b(?:h|he|hai|hain|ho)\b/gi, ' ')
                .replace(/\s+/g, ' ')
                .trim();
            const canonicalConceptMatches = records.filter(r => r?.service_subtype === 'concept_definition').flatMap(r => {
                const vals = [r.id, r.short_name, r.name, r.name_hi]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())
                    .filter(v => v.length >= 3);
                return vals.filter(v => v === normalizedDefinitionSubject || v === definitionSubject).map(hit => ({ raw:r, hit }));
            });
            const uniqueCanonicalConcepts = [...new Map(canonicalConceptMatches.map(x => [String(x.raw.id || x.raw.scheme_id), x.raw])).values()];
            if (uniqueCanonicalConcepts.length === 1) {
                return { ...uniqueCanonicalConcepts[0], __exactConceptDefinition: true };
            }
            const concreteMatches = records.filter(r => r?.service_subtype !== 'concept_definition').flatMap(r => {
                // For definition turns, only true identity fields may establish a
                // concrete record. Keyword/colloquial/hybrid question fields are
                // deliberately excluded so `TReDS kya hai` cannot bind to the
                // Udyam Registration record merely because TReDS is mentioned there.
                const vals = [r.id, r.short_name, r.name, r.name_hi,
                    ...(Array.isArray(r.aliases) ? r.aliases : []),
                    ...(Array.isArray(r.synonyms) ? r.synonyms : [])]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())
                    .filter(v => v.length >= 3);
                const normalizedVals = new Set(vals);
                // Allow a natural spoken form that omits a generic trailing
                // record-type word such as `scheme`/`yojana` from the canonical name.
                for (const v of vals) {
                    const stripped = v.replace(/(?:\s+\b(?:scheme|yojana|policy|programme|program|service)\b)+$/i, '').replace(/\s+/g, ' ').trim();
                    if (stripped.length >= 3) normalizedVals.add(stripped);
                }
                return [...normalizedVals].filter(v => v === definitionSubject).map(hit => ({ raw: r, hit }));
            });
            const uniqueConcrete = [...new Map(concreteMatches.map(x => [String(x.raw.id || x.raw.scheme_id), x.raw])).values()];
            if (uniqueConcrete.length === 1) return uniqueConcrete[0];

            const conceptMatches = records.filter(r => r?.service_subtype === 'concept_definition').flatMap(r => {
                const vals = [r.id, r.short_name, r.name, r.name_hi,
                    ...(Array.isArray(r.keywords) ? r.keywords : []),
                    ...(Array.isArray(r.synonyms) ? r.synonyms : []),
                    ...(Array.isArray(r.typo_variants) ? r.typo_variants : []),
                    ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                    ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())
                    .filter(v => v.length >= 3);
                return vals.filter(v => v === definitionSubject).map(hit => ({ raw: r, hit }));
            });
            const uniqueConcepts = [...new Map(conceptMatches.map(x => [String(x.raw.id || x.raw.scheme_id), x.raw])).values()];
            // Mark an exact concept match for direct concept dispatch. Do not let
            // the generic leading-identity fast path render a concept_definition
            // as a normal scheme/service detail card (e.g. CFC or TReDS).
            if (uniqueConcepts.length === 1) {
                return { ...uniqueConcepts[0], __exactConceptDefinition: true };
            }
        }

        const matches = [];
        for (const raw of records) {
            const values = [raw.id, raw.short_name, raw.name, raw.name_hi, ...(Array.isArray(raw.keywords) ? raw.keywords : []), ...(Array.isArray(raw.aliases) ? raw.aliases : []), ...(Array.isArray(raw.synonyms) ? raw.synonyms : []), ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim()).filter(v => v.length >= 4);
            const hit = values.filter(v => q === v || q.startsWith(v + ' ') || q.startsWith(v + ' में') || q.startsWith(v + ' me') || q.startsWith(v + ' mein')).sort((a,b)=>b.length-a.length)[0];
            if (hit) matches.push({ raw, hit });
        }
        matches.sort((a,b)=>b.hit.length-a.hit.length);
        return matches.length ? matches[0].raw : null;
    })();

    // Exact concept-definition identity must dispatch through the dedicated
    // concept formatter, not through the generic leading-identity detail path.
    // This preserves the generic `CFC kya hai?` concept behavior and prevents
    // exact concepts such as TReDS from being rendered as unrelated service cards.
    // Generic handloom/powerloom scheme wording is inherently ambiguous in the
    // current registry: multiple canonical records cover these terms. Do not let
    // a single keyword match select one calculation model without a named scheme.
    if (!nluResult.plan?.multiIntent && (!context.context?.activeEntity?.id || turnIsNewAmbiguousSubject)) {
        const qLoom = String(question || '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const loomTerm = /\b(handloom|powerloom)\b/i.exec(qLoom)?.[1];
        const genericLoomPhrase = loomTerm && /\b(?:scheme|yojana|subsidy|grant|calculation|calculate|kitna|kitni|automatic)\b/i.test(qLoom);
        const loomCandidates = loomTerm ? (context.allSchemes || []).filter(r => {
            if (r?.service_subtype === 'concept_definition') return false;
            const vals = [r.name, r.name_hi, r.short_name, ...(r.keywords || []), ...(r.synonyms || []), ...(r.colloquial_searches || []), ...(r.hinglish_queries || [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' '));
            return vals.some(v => new RegExp('\\b' + loomTerm + '\\b', 'i').test(v));
        }) : [];
        if (genericLoomPhrase && loomCandidates.length > 1) {
            const candidates = loomCandidates.slice(0, 6).map(r => ({ id: r.id || r.scheme_id, name: r.name || r.name_hi, type: r.record_type === 'Service' || r._isService ? 'service' : 'scheme' }));
            const names = candidates.map(c => c.name).filter(Boolean);
            return {
                reply: lang === 'hi'
                    ? `कृपया ${loomTerm} से जुड़ी सही योजना बताइए। इस शब्द से कई सत्यापित योजनाएं मेल खाती हैं:\n${names.map((n,i)=>`${i+1}. ${n}`).join('\n')}`
                    : `Please specify which ${loomTerm} scheme you mean. Multiple verified schemes match this term:\n${names.map((n,i)=>`${i+1}. ${n}`).join('\n')}`,
                mode: 'clarification_needed',
                intent: 'AMBIGUOUS_SCHEME_MATCH',
                candidates,
                score: 95,
                understanding: questionUnderstanding,
                updatedContext: {
                    ...updatedContext,
                    ...(turnIsNewAmbiguousSubject
                        ? {
                            activeEntity: null,
                            activeEntities: candidates,
                            calculationInputs: null,
                            recommendationCandidates: null,
                            recommendationEntities: null
                        }
                        : {}),
                    pendingClarification: { kind: 'entity_selection', candidates, createdFrom: String(question || '').trim() }
                }
            };
        }
    }

    if (leadingExplicitRecord?.__exactConceptDefinition && !nluResult.plan?.multiIntent) {
        const conceptRecord = { ...leadingExplicitRecord };
        delete conceptRecord.__exactConceptDefinition;
        const conceptResult = await handleConceptDefinition(question, null, lang);
        if (conceptResult) {
            conceptResult.scheme = conceptRecord;
            conceptResult.updatedContext = {
                ...updatedContext,
                activeEntity: { type: 'service', id: conceptRecord.id || conceptRecord.scheme_id },
                activeEntities: null
            };
            return conceptResult;
        }
    }

    if (leadingExplicitRecord && !detectExplicitComparisonRequest(question, nluResult)) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: leadingExplicitRecord.id || leadingExplicitRecord.scheme_id,
            scheme_id: leadingExplicitRecord.id || leadingExplicitRecord.scheme_id,
            scheme_name: leadingExplicitRecord.name || leadingExplicitRecord.scheme_name,
            record_type: leadingExplicitRecord.record_type || (leadingExplicitRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'leading_identity'
        };
        const leadingEligibilityCue = /\b(?:eligible|eligibility|qualify|who\s+can|who\s+can\s+take|who\s+can\s+get|who\s+can\s+apply|kaun\s+le\s+sakta|kaun\s+le\s+sakte|kaun\s+apply|age\s+limit|age\s+required|without|bina|nahi\s+hai(?:\s+to)?)\b|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु/i.test(String(question || ''));
        const leadingCalculationCue = /\b(?:subsidy|grant|calculate|calculation|project\s*cost|investment|loan\s*amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(String(question || ''));
        if (!leadingExplicitRecord.calculation) {
            // Eligibility/documents/process questions must continue into their
            // dedicated handlers instead of being collapsed into a generic INFO_GET
            // scheme card by this leading-identity fast path.
            const leadingQuestion = String(question || '');
            const leadingDocsCue = /\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(leadingQuestion);
            const leadingPortalCue = /\b(?:official\s+portal|portal|website|url|official\s+site|official\s+link)\b|पोर्टल|वेबसाइट|यूआरएल|लिंक/i.test(leadingQuestion);
            const leadingProcessCue = /\b(?:process|procedure|application\s+process|how\s+to\s+apply|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kaha\s+hot(?:i|e)|kahan\s+hot(?:i|e)|training\s+(?:kaha|kahan|kaise)|kaise\s+kare|kaise\s+kr\s+sakte|online)\b|आवेदन|प्रक्रिया|पंजीकरण|ऑनलाइन|प्रशिक्षण/i.test(leadingQuestion);
            if (leadingEligibilityCue && !leadingCalculationCue) {
                nluResult.intent = 'CHECK_ELIGIBILITY';
                nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
            } else if (leadingDocsCue) {
                nluResult.intent = 'LIST_DOCUMENTS';
            } else if (leadingPortalCue) {
                // Portal is a field-level informational request. Preserve the
                // concise portal response while using the established scheme/service
                // detail mode expected by the current benchmark contract.
                const portalResult = buildRequestedFieldResponse(leadingExplicitRecord, leadingQuestion, lang);
                if (portalResult) {
                    portalResult.mode = leadingExplicitRecord.record_type === 'Service' || leadingExplicitRecord._isService ? 'service_detail_full' : 'scheme_detail_full';
                    portalResult.intent = 'ASK_PORTAL';
                    return portalResult;
                }
                nluResult.intent = 'ASK_PORTAL';
            } else if (leadingProcessCue) {
                nluResult.intent = 'ASK_PROCESS';
            } else if (/\b(?:formula|calculation|formulae)\b.*\b(?:mat|nahi|not|do not|don't)\b|\b(?:mat|nahi|not|do not|don't)\b.*\b(?:formula|calculation)\b/i.test(leadingQuestion)) {
                const name = lang === 'hi' ? (leadingExplicitRecord.name_hi || leadingExplicitRecord.name || leadingExplicitRecord.scheme_name) : (leadingExplicitRecord.name || leadingExplicitRecord.scheme_name);
                const reply = lang === 'hi'
                    ? `**${name}** के लिए वर्तमान सत्यापित डेटा में इस तरह की amount-based calculation उपलब्ध नहीं है। इसलिए मैं PMEGP या किसी दूसरी योजना का formula इस योजना पर लागू नहीं करूँगा।`
                    : `The current verified record for **${name}** does not define this amount-based calculation. I will not apply the PMEGP or any other scheme's formula to this scheme.`;
                return { reply, mode: 'info_get', score: 98, scheme: leadingExplicitRecord, updatedContext: { ...updatedContext, activeEntity: { type: leadingExplicitRecord.record_type === 'Service' || leadingExplicitRecord._isService ? 'service' : 'scheme', id: leadingExplicitRecord.id || leadingExplicitRecord.scheme_id }, activeEntities: null } };
            } else {
                return { reply: (await buildDetailedSchemeResponse(leadingExplicitRecord, lang)).reply, mode: leadingExplicitRecord.record_type === 'Service' || leadingExplicitRecord._isService ? 'service_detail_full' : 'scheme_detail_full', score: 98, scheme: leadingExplicitRecord, updatedContext: { ...updatedContext, activeEntity: { type: leadingExplicitRecord.record_type === 'Service' || leadingExplicitRecord._isService ? 'service' : 'scheme', id: leadingExplicitRecord.id || leadingExplicitRecord.scheme_id }, activeEntities: null } };
            }
        } else if (nluResult.entities?.amount != null) {
            nluResult.intent = 'CALCULATE';
        }
    }
    // Formula-contamination guard: if the named subject has no calculation schema
    // and the user explicitly says not to apply another scheme's formula, answer
    // from the subject record instead of allowing secondary scheme mentions to
    // trigger a calculation path.
    if (leadingExplicitRecord && !leadingExplicitRecord.calculation && /\b(?:formula|calculation|formulae)\b.*\b(?:mat|nahi|not|do not|don't)\b|\b(?:mat|nahi|not|do not|don't)\b.*\b(?:formula|calculation)\b/i.test(String(question || ''))) {
        const name = lang === 'hi' ? (leadingExplicitRecord.name_hi || leadingExplicitRecord.name || leadingExplicitRecord.scheme_name) : (leadingExplicitRecord.name || leadingExplicitRecord.scheme_name);
        const reply = lang === 'hi'
            ? `**${name}** के लिए वर्तमान सत्यापित डेटा में इस तरह की amount-based calculation उपलब्ध नहीं है। इसलिए मैं PMEGP या किसी दूसरी योजना का formula इस योजना पर लागू नहीं करूँगा।`
            : `The current verified record for **${name}** does not define this amount-based calculation. I will not apply the PMEGP or any other scheme's formula to this scheme.`;
        return { reply, mode: 'info_get', score: 98, scheme: leadingExplicitRecord, updatedContext: { ...updatedContext, activeEntity: { type: leadingExplicitRecord.record_type === 'Service' || leadingExplicitRecord._isService ? 'service' : 'scheme', id: leadingExplicitRecord.id || leadingExplicitRecord.scheme_id }, activeEntities: null } };
    }
    // Formula-contamination guard for any concrete entity resolved by the parser,
    // even when the record did not qualify for the leading-identity lock.
    const formulaTargetId = nluResult.entities?.entity_id;
    const formulaTargetRecord = !leadingExplicitRecord && formulaTargetId
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(formulaTargetId))
        : null;
    if (formulaTargetRecord && !formulaTargetRecord.calculation && /\b(?:formula|calculation|formulae)\b.*\b(?:mat|nahi|not|do not|don't)\b|\b(?:mat|nahi|not|do not|don't)\b.*\b(?:formula|calculation)\b/i.test(String(question || ''))) {
        const name = lang === 'hi' ? (formulaTargetRecord.name_hi || formulaTargetRecord.name || formulaTargetRecord.scheme_name) : (formulaTargetRecord.name || formulaTargetRecord.scheme_name);
        const reply = lang === 'hi'
            ? `**${name}** के लिए वर्तमान सत्यापित डेटा में इस तरह की amount-based calculation उपलब्ध नहीं है। इसलिए मैं PMEGP या किसी दूसरी योजना का formula इस योजना पर लागू नहीं करूँगा।`
            : `The current verified record for **${name}** does not define this amount-based calculation. I will not apply the PMEGP or any other scheme's formula to this scheme.`;
        return { reply, mode: 'info_get', score: 98, scheme: formulaTargetRecord, updatedContext: { ...updatedContext, activeEntity: { type: formulaTargetRecord.record_type === 'Service' || formulaTargetRecord._isService ? 'service' : 'scheme', id: formulaTargetRecord.id || formulaTargetRecord.scheme_id }, activeEntities: null } };
    }


    // Current-turn explicit subject guard: when one named scheme is the grammatical
    // subject of the question (e.g. `MUDRA me ... PMEGP wala formula ...`), keep that
    // canonical record even if another scheme name appears later as a comparison/
    // negative reference. This is data-driven from the live registry and prevents
    // formula/entity contamination without hard-coding scheme names.
    const explicitSubjectRecord = (() => {
        const q = String(question || '').toLowerCase().normalize('NFKC');
        const records = context.allSchemes || [];
        const matches = records.map(raw => {
            const values = [raw.id, raw.short_name, raw.name, raw.name_hi, ...(Array.isArray(raw.aliases) ? raw.aliases : []), ...(Array.isArray(raw.synonyms) ? raw.synonyms : []), ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim()).filter(v => v.length >= 3);
            let best = null;
            for (const value of values) {
                const idx = q.indexOf(value);
                if (idx < 0) continue;
                const after = q.slice(idx + value.length).trim();
                if (/^(?:me|mein|में|में|का|के|की|par|पर|ki|ka|ke|wale|wala|वाला|वाली|वाले)\b/i.test(after)) {
                    if (!best || value.length > best.length) best = { value, idx };
                }
            }
            return best ? { raw, ...best } : null;
        }).filter(Boolean).sort((a,b) => a.idx - b.idx || b.value.length - a.value.length);
        return matches.length ? matches[0].raw : null;
    })();
    const currentEntityForSubjectGuard = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const conceptSubjectMustNotOverwriteConcrete = Boolean(
        explicitSubjectRecord?.service_subtype === 'concept_definition' &&
        currentEntityForSubjectGuard &&
        currentEntityForSubjectGuard.service_subtype !== 'concept_definition'
    );
    if (explicitSubjectRecord &&
        (!nluResult.entities?.entity_id || String(nluResult.entities.entity_id) !== String(explicitSubjectRecord.id || explicitSubjectRecord.scheme_id)) &&
        !conceptSubjectMustNotOverwriteConcrete) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: explicitSubjectRecord.id || explicitSubjectRecord.scheme_id,
            scheme_id: explicitSubjectRecord.id || explicitSubjectRecord.scheme_id,
            scheme_name: explicitSubjectRecord.name || explicitSubjectRecord.scheme_name,
            record_type: explicitSubjectRecord.record_type || (explicitSubjectRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'explicit_subject'
        };
    }

    // Category-benefit questions are informational unless the user also supplies
    // a full amount-based calculation profile. For example, an OBC user asking
    // whether PMEGP special-category benefits apply should not be forced to provide
    // project cost/location/sector first. Read the applicable category rules from
    // the resolved scheme's canonical calculation definition.
    const categoryBenefitCue = /\b(?:special category|category benefit|benefit|benefits|extra benefit|support|obc|sc|st|महिला|पिछड़ा|विशेष श्रेणी|लाभ|सहायता)\b/i.test(String(question || ''));
    if (categoryBenefitCue) {
        const qNormDirect = String(question || '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const named = (context.allSchemes || []).map(raw => {
            const aliases = [raw.id, raw.short_name, raw.name, raw.name_hi,
                ...(Array.isArray(raw.keywords) ? raw.keywords : []),
                ...(Array.isArray(raw.synonyms) ? raw.synonyms : []),
                ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim())
                .filter(v => v.length >= 3);
            const hit = aliases.filter(v => qNormDirect.includes(v)).sort((a,b)=>b.length-a.length)[0];
            return hit ? { raw, hit } : null;
        }).filter(Boolean).sort((a,b)=>b.hit.length-a.hit.length);
        const uniqueNamed = [...new Map(named.map(x => [String(x.raw.id || x.raw.scheme_id), x])).values()];
        const strongestNamed = uniqueNamed.sort((a,b) => b.hit.length - a.hit.length)[0];
        if (strongestNamed && strongestNamed.hit.length >= 4) {
            const target = strongestNamed.raw;
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: target.id || target.scheme_id, scheme_id: target.id || target.scheme_id, scheme_name: target.name, record_type: target.record_type || 'Scheme', entityResolutionSource: 'category_benefit_direct_identity' };
            context.context = { ...(context.context || {}), activeEntity: { type: 'scheme', id: target.id || target.scheme_id } };
        }
    }
    const categoryRecord = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const categoryWithoutAmount = categoryRecord && nluResult.entities?.user_category === 'special' && categoryBenefitCue && nluResult.entities?.amount == null && categoryRecord.calculation;
    if (categoryWithoutAmount) {
        const calc = categoryRecord.calculation;
        const rules = Array.isArray(calc.rules) ? calc.rules.filter(r => /special/i.test(String(r.condition || ''))) : [];
        if (rules.length) {
            const rows = rules.map(r => {
                const c = String(r.condition || '').replace(/user_category == 'special' &&?/i, '').replace(/project_type == '.*?' &&?/i, '').trim();
                const rate = r.variables?.subsidy_rate ?? r.variables?.margin_rate ?? r.variables?.state_rate ?? r.variables?.goi_rate ?? null;
                return rate != null ? `${c || 'special category'}: ${rate}%` : c;
            }).filter(Boolean);
            const name = categoryRecord.name_hi || categoryRecord.name || categoryRecord.scheme_name;
            const reply = lang === 'hi'
                ? `**${name}** में आपकी **विशेष श्रेणी** के बारे में उपलब्ध नियम:

• OBC/SC/ST/अन्य notified special-category beneficiaries को लागू special-category rate/benefit शर्तों के अनुसार मिलता है।
${rows.map(x => `• ${x}`).join('\n')}

सटीक subsidy/loan amount निकालने के लिए project cost, location और sector जैसी आवश्यक जानकारी अलग से चाहिए।`
                : `For **${name}**, the available rules treat OBC/SC/ST and other notified beneficiaries under the applicable special-category provisions.\n${rows.map(x => `• ${x}`).join('\n')}\n\nA precise amount calculation still requires the remaining inputs such as project cost, location and sector.`;
            return { reply, mode: 'info_get', score: 98, scheme: categoryRecord, updatedContext: { ...updatedContext, activeEntity: { type: categoryRecord.record_type === 'Service' || categoryRecord._isService ? 'service' : 'scheme', id: categoryRecord.id || categoryRecord.scheme_id }, activeEntities: null } };
        }
    }

    // Generic schema-driven promotion: if the resolved record exposes a numeric
    // calculation input and the user explicitly supplies that input (for example
    // `MICE scheme me 100 participants`), treat it as a calculation even when
    // the user did not type the word 'calculate'. The calculation engine itself
    // remains fully data-driven.
    const resolvedForNumericCue = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    if (resolvedForNumericCue && hasNumericSchemaInputCue(resolvedForNumericCue, question)) {
        nluResult.intent = 'CALCULATE';
        nluResult.entities = { ...(nluResult.entities || {}), schemaNumericInputCue: true };
    }

    // Comparison must outrank a generic calculation/info intent when the user
    // explicitly names two or more canonical records. This prevents a single
    // scheme from swallowing a multi-scheme question such as `PMEGP vs MYSY vs
    // ODOP Margin Money`. The comparison handler remains registry/data-driven.
    if (detectExplicitComparisonRequest(question, nluResult)) {
        const compareEntities = nluResult.entities.compare_entities;
        nluResult.intent = 'COMPARE_SCHEMES';
        nluResult.entities.scheme1 = compareEntities[0]?.name || nluResult.entities.scheme1;
        nluResult.entities.scheme2 = compareEntities[1]?.name || nluResult.entities.scheme2;
        // Comparison is a complete top-level intent. Execute it before any
        // single-scheme calculation/eligibility heuristic can collapse the query.
        const earlyComparison = await handleComparison(nluResult, lang, context);
        if (earlyComparison) {
            earlyComparison.updatedContext = { ...updatedContext, ...(earlyComparison.updatedContext || {}) };
            return earlyComparison;
        }
    }

    // URL identity is handled by the pre-parser F9 gate above and the
    // parser-level fail-closed guard in queryParser.js.

    // A same-scheme numeric calculation plus a field-specific sub-intent such as
    // ASK_INTEREST is one calculation, not two independently executable intents.
    // Keep true multi-intent requests (documents + calculation, comparison, etc.)
    // untouched.
    if (nluResult?.plan?.multiIntent && nluResult?.entities?.entity_id && !nluResult?.entities?.compare_entities) {
        const intents = Array.isArray(nluResult.plan.intents) ? nluResult.plan.intents.map(String) : [];
        const hasCalc = intents.includes('CALCULATE');
        const calculationSubIntents = new Set(['ASK_INTEREST','ASK_SUBSIDY']);
        const onlyCalcAndSubIntent = hasCalc && intents.length > 1 && intents.every(i => i === 'CALCULATE' || calculationSubIntents.has(i));
        if (onlyCalcAndSubIntent) {
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['CALCULATE'], multiIntent: false };
            nluResult.intent = 'CALCULATE';
        }
    }

    const validatedMultiIntentResult = await executeValidatedMultiIntentPlan(nluResult, question, lang, context, updatedContext);
    if (validatedMultiIntentResult) return validatedMultiIntentResult;
    // Capture the parser's validated multi-intent plan before later legacy
    // heuristics run. This snapshot is used only to prevent a field/concept
    // fast-path from swallowing an otherwise valid multi-intent request.
    const protectedMultiIntentPlan = nluResult.plan?.multiIntent
        ? JSON.parse(JSON.stringify(nluResult.plan))
        : null;

    // V16.3.2 SAFE UNIVERSAL AMBIGUITY GUARD:
    // Clarify only when there is a genuinely ambiguous identity and no unique
    // registry-derived exact identity. Existing conversation, recommendation,
    // and comparison routes remain protected. No scheme names/IDs are hardcoded.
    const qNormForIdentity = String(question || '').toLowerCase().normalize('NFKC').replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').replace(/\s+/g, ' ').trim();
    const identityCandidatesByAlias = new Map();
    for (const rec of (context.allSchemes || [...(context.schemes || []), ...(context.services || [])])) {
        const aliases = [rec.name, rec.name_hi, rec.short_name, ...(Array.isArray(rec.typo_variants) ? rec.typo_variants : [])]
            .filter(Boolean)
            .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[^a-z0-9\u0900-\u097f]+/g, ' ').replace(/\s+/g, ' ').trim())
            .filter(v => v.length >= 4);
        for (const alias of aliases) {
            if (!qNormForIdentity.includes(alias)) continue;
            if (!identityCandidatesByAlias.has(alias)) identityCandidatesByAlias.set(alias, new Set());
            identityCandidatesByAlias.get(alias).add(String(rec.id || rec.scheme_id));
        }
    }
    const hasUniqueExplicitRegistryIdentity = Array.from(identityCandidatesByAlias.values()).some(ids => ids.size === 1);
    const ambiguityRepresentsNewSubject = turnIsNewAmbiguousSubject;

    const universalAmbiguityEligible =
        nluResult.intent === 'AMBIGUOUS_SCHEME_MATCH' &&
        !nluResult.entities?.compare_entities &&
        !nluResult.plan?.multiIntent &&
        (!context.context?.activeEntity?.id || ambiguityRepresentsNewSubject) &&
        !context.context?.pendingClarification &&
        !nluResult.entities?.ask_age_based_recommendation &&
        !['RECOMMEND_SCHEME','COMPARE_SCHEMES','DEFINE_CONCEPT','ASK_AGE_RECOMMENDATION'].includes(String(nluResult.intent || '').toUpperCase()) &&
        !(/\b(?:loan|credit|finance|funding|लोन|ऋण|वित्त|पैसा)\b/i.test(String(question || '')) && /\b(?:subsidy|grant|assistance|सब्सिडी|अनुदान|सहायता)\b/i.test(String(question || ''))) &&
        !hasUniqueExplicitRegistryIdentity &&
        Array.isArray(nluResult.entities?.ambiguous_candidate_records) &&
        nluResult.entities.ambiguous_candidate_records.length > 1;

    if (universalAmbiguityEligible) {
        const candidateRecords = nluResult.entities.ambiguous_candidate_records
            .filter(Boolean)
            .slice(0, 6)
            .map(c => ({
                id: c.id || c.scheme_id,
                name: c.name || c.scheme_name || c.title || c.name_hi,
                type: c.type || (c.record_type === 'Service' || c._isService ? 'service' : 'scheme')
            }))
            .filter(c => c.id && c.name);
        if (candidateRecords.length > 1) {
            const recommendedId = nluResult.entities?.ambiguous_recommended_id
                ? String(nluResult.entities.ambiguous_recommended_id)
                : null;
            const candidates = candidateRecords.map(c => ({
                ...c,
                ...(recommendedId && String(c.id) === recommendedId ? { recommended: true } : {})
            }));
            const recommended = candidates.find(c => c.recommended);
            const pendingClarification = {
                kind: 'entity_selection',
                candidates,
                createdFrom: String(question || '').trim(),
                intentHint: String(nluResult.intent || 'UNKNOWN'),
                recommendedId: recommended?.id || null
            };
            return {
                reply: lang === 'hi'
                    ? `${recommended?.name ? `आपके बताए उद्देश्य के आधार पर **${recommended.name}** सबसे प्रासंगिक दिख रही है; फिर भी कृपया नीचे से सही योजना चुनें।` : 'आपके प्रश्न से कई योजनाएं मेल खा रही हैं। कृपया नीचे से सही योजना चुनें।'}`
                    : `${recommended?.name ? `Based on your stated purpose, **${recommended.name}** appears most relevant; please still choose the scheme you mean.` : 'Multiple schemes match your wording. Please choose the scheme you mean.'}`,
                mode: 'clarification_needed',
                candidates,
                clarificationType: 'entity_selection',
                ambiguousSelection: true,
                score: 96,
                // A genuinely new ambiguous subject supersedes the prior active
                // entity. Clear entity-bound calculation state so the next turn
                // cannot execute the previous scheme's calculator against the new
                // topic. User profile remains intact.
                updatedContext: {
                    ...updatedContext,
                    ...(ambiguityRepresentsNewSubject
                        ? {
                            activeEntity: null,
                            activeEntities: candidates,
                            calculationInputs: null,
                            recommendationCandidates: null,
                            recommendationEntities: null
                        }
                        : {}),
                    pendingClarification
                }
            };
        }
    }

    // V14: age-based recommendation is a first-class route. Do this immediately
    // after parsing so generic fallbacks/data-unavailable paths cannot swallow
    // an age query before the structured eligibility filter runs.
    const hasExplicitSupportNeed = /\b(?:training|skill|loan|credit|funding|finance|marketing|export|promotion)\b|प्रशिक्षण|कौशल|लोन|ऋण|वित्त|मार्केटिंग|निर्यात|प्रचार/i.test(String(question || ''));
    const ageOnlyRecommendationTurn = nluResult.entities?.ask_age_based_recommendation &&
        Number.isFinite(Number(nluResult.entities.age)) &&
        !hasExplicitSupportNeed &&
        !nluResult.entities?.purpose &&
        !nluResult.entities?.sector &&
        !nluResult.entities?.financingNeed;
    if (ageOnlyRecommendationTurn) {
        const ageRecommendation = await handleRecommendation(nluResult, lang, context);
        if (ageRecommendation) {
            ageRecommendation.updatedContext = { ...updatedContext, ...(ageRecommendation.updatedContext || {}) };
            return ageRecommendation;
        }
    }

    // Generic query tokens used by dynamic identity scoring. Values are vocabulary-neutral;
    // record identities still come exclusively from the live JSON corpus.
    const directIdentityGeneric = new Set(['subsidy','grant','loan','loans','credit','finance','funding','project','investment','manufacturing','service','business','scheme','yojana','policy','portal','process','documents','document','registration','employment','generation','programme','program','prime','minister','india','current','special','general','category','urban','rural','location','area','शहरी','ग्रामीण','स्थान','क्षेत्र','सामान्य','विशेष','श्रेणी','eligibility','eligible','kya','hai','he','ka','ke','ki','mein','me','iske','liye','is','it','ye','this','that','what','who','how','why','which','please','official','milega','milta','milti','chahiye','kitna','kitni']);

    // Definition identity guard: a uniquely present multi-word canonical identity
    // from the JSON corpus outranks a generic concept token. This is intentionally
    // registry-driven, so `ODOP CFC kya hai?` resolves to the ODOP CFC scheme while
    // a bare `CFC kya hai?` can still resolve to the generic CFC concept record.
    const isDefinitionQuestion = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(String(question || ''));
    const currentResolvedRecord = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const definitionHasNoConcreteIdentity = isDefinitionQuestion && !context.context?.activeEntity?.id && currentResolvedRecord && currentResolvedRecord.service_subtype !== 'concept_definition';
    const definitionHasUnmentionedConcept = isDefinitionQuestion && !context.context?.activeEntity?.id && currentResolvedRecord?.service_subtype === 'concept_definition' && (() => {
        const q = String(question || '').toLowerCase().normalize('NFKC');
        const values = [currentResolvedRecord.id, currentResolvedRecord.name, currentResolvedRecord.name_hi, currentResolvedRecord.short_name,
            ...(Array.isArray(currentResolvedRecord.keywords) ? currentResolvedRecord.keywords : []),
            ...(Array.isArray(currentResolvedRecord.synonyms) ? currentResolvedRecord.synonyms : []),
            ...(Array.isArray(currentResolvedRecord.typo_variants) ? currentResolvedRecord.typo_variants : []),
            ...(Array.isArray(currentResolvedRecord.colloquial_searches) ? currentResolvedRecord.colloquial_searches : [])
        ].filter(Boolean);
        return !values.some(v => {
            const a = String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
            if (!a || a.length < 3) return false;
            return q.includes(a);
        });
    })();
    if (definitionHasNoConcreteIdentity || definitionHasUnmentionedConcept) {
        // A generic definition question must not inherit a weak fuzzy entity.
        // Concrete scheme/service identity must be present in the query itself
        // (or come from a legitimate active conversation context).
        delete nluResult.entities.entity_id;
        delete nluResult.entities.scheme_id;
        delete nluResult.entities.scheme_name;
        delete nluResult.entities.record_type;
        delete nluResult.entities.candidates;
        delete nluResult.entities.scheme_candidates;
        nluResult.intent = 'DEFINE_CONCEPT';
        nluResult.plan = { ...(nluResult.plan || {}), slots: { ...(nluResult.plan?.slots || {}), entity: null, entity_name: null }, intents: ['INFO_GET'], multiIntent: false };
    }

    if (isDefinitionQuestion) {
        const qn = String(question || '').toLowerCase().normalize('NFKC');
        const genericDefinitionTokens = new Set(['what','is','are','full','form','expansion','meaning','define','definition','kya','hai','he','hota','ka','matlab','क्या','है','पूरा','नाम','पूर्ण','रूप','मतलब','अर्थ']);
        const identityHits = (context.allSchemes || [])
            .filter(r => r?.service_subtype !== 'concept_definition')
            .flatMap(r => {
                const values = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])].filter(Boolean);
                const hits = [];
                for (const raw of values) {
                    const alias = String(raw).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
                    const tokens = alias.split(/\s+/).filter(Boolean).filter(t => !genericDefinitionTokens.has(t));
                    if (tokens.length < 2) continue;
                    const coverage = tokens.filter(t => qn.includes(t)).length / tokens.length;
                    if (qn.includes(alias) || (coverage >= 0.75 && tokens.length >= 2)) hits.push({ r, alias, coverage });
                }
                if (!hits.length) return [];
                hits.sort((a,b) => b.alias.length - a.alias.length || b.coverage - a.coverage);
                return [{ r, hit: hits[0] }];
            });
        const uniqueIdentityHits = [...new Map(identityHits.map(x => [String(x.r.id || x.r.scheme_id), x])).values()];
        if (uniqueIdentityHits.length === 1) {
            const r = uniqueIdentityHits[0].r;
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: r.id || r.scheme_id,
                scheme_id: r.id || r.scheme_id,
                scheme_name: r.name,
                record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'),
                entityResolutionSource: 'definition_registry'
            };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // If the understanding layer has a concrete JSON record ID and the user
    // is clearly asking a financial/calculation question, preserve that
    // registry resolution even when the lightweight parser classified the turn
    // too weakly. This remains fully dynamic: the ID comes from the current
    // schemes.json/services.json registry, never from a hardcoded scheme map.
    const understandingRecordId = questionUnderstanding?.entities?.specificSchemeId || questionUnderstanding?.entities?.specificServiceId || null;
    const understandingAmount = questionUnderstanding?.entities?.amount ?? null;
    const financialCueForUnderstanding = /(?:calculate|calculation|compute|subsidy|grant|loan|margin\s+money|funding|contribution|kitna|kitni|गणना|सब्सिडी|अनुदान|मार्जिन\s+मनी|ऋण|कितना|कितनी)/i.test(String(question || ''));
    if (understandingRecordId && (understandingAmount != null || financialCueForUnderstanding)) {
        const understoodRecord = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(understandingRecordId));
        const currentResolved = nluResult.entities?.entity_id
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
            : null;
        const currentIsGenericConcept = currentResolved?.service_subtype === 'concept_definition';
        const canUpgradeToUnderstandingRecord = !currentResolved || currentIsGenericConcept;
        if (understoodRecord && canUpgradeToUnderstandingRecord && understoodRecord.service_subtype !== 'concept_definition') {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: understoodRecord.id || understoodRecord.scheme_id,
                scheme_id: understoodRecord.id || understoodRecord.scheme_id,
                scheme_name: understoodRecord.name,
                record_type: understoodRecord.record_type || (understoodRecord._isService ? 'Service' : 'Scheme'),
                entityResolutionSource: 'understanding_registry'
            };
            nluResult.intent = financialCueForUnderstanding ? 'CALCULATE' : nluResult.intent;
        }
    }


    // Final post-understanding definition identity lock. The understanding layer
    // may identify a generic concept such as CFC; when the current query also
    // contains one unique multi-word canonical JSON identity, that concrete record
    // is authoritative for this turn. No scheme name/id is hardcoded here.
    if (isDefinitionQuestion) {
        const qDefinition = String(question || '').toLowerCase().normalize('NFKC');
        const definitionHits = (context.allSchemes || [])
            .filter(r => r?.service_subtype !== 'concept_definition')
            .flatMap(r => {
                const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
                const hits = vals.filter(v => v.split(/\s+/).length >= 2 && v.length >= 4 && qDefinition.includes(v));
                if (!hits.length) return [];
                return [{ r, hit: hits.sort((a, b) => b.length - a.length)[0] }];
            });
        const uniqueDefinitionRecords = [...new Map(definitionHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqueDefinitionRecords.length === 1) {
            const r = uniqueDefinitionRecords[0];
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: r.id || r.scheme_id,
                scheme_id: r.id || r.scheme_id,
                scheme_name: r.name,
                record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'),
                entityResolutionSource: 'definition_registry_lock',
                definition_registry_lock: true
            };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Highest-priority recommendation continuation: once a recommendation list
    // exists in session context, new discriminators are evaluated ONLY against
    // those JSON-backed candidates before any global calculation/entity search.
    // This prevents a follow-up such as `20 lakh project hai` from jumping to a
    // completely unrelated scheme because of a generic subsidy keyword.
    if (!context.context?.activeEntity?.id && Array.isArray(context.context?.recommendationCandidates) && context.context.recommendationCandidates.length) {
        const candidateIds = new Set(context.context.recommendationCandidates.map(c => String(c.id || c.scheme_id || '')));
        const candidateRecords = (context.allSchemes || [...context.schemes, ...context.services]).filter(r => candidateIds.has(String(r.id || r.scheme_id)) && !(r._isService || r.record_type === 'Service'));
        const hasNewDiscriminator = Boolean(
            nluResult.entities?.amount != null || nluResult.entities?.project_cost != null ||
            nluResult.entities?.sector || nluResult.entities?.user_category ||
            Number.isFinite(Number(nluResult.entities?.age)) ||
            /\b(?:lakh|lac|crore|budget|project|manufacturing|service|sector|category|sc|st|obc|woman|women|age)\b|लाख|करोड़|विनिर्माण|सेवा|श्रेणी|उम्र/i.test(String(question || ''))
        );
        if (candidateRecords.length && hasNewDiscriminator) {
            const originalText = String(context.context?.recommendationQuery || '');
            const refinementText = `${originalText} ${question}`.trim();
            const mergedEntities = { ...context.context?.recommendationEntities, ...(nluResult.entities || {}) };
            const scored = candidateRecords.map(raw => ({ raw, fit: recommendationFit(raw, mergedEntities, refinementText) }))
                .filter(x => Number.isFinite(x.fit.score) && x.fit.score > -5000)
                .sort((a,b) => b.fit.score - a.fit.score);
            const top = scored[0], second = scored[1];
            if (top && (!second || top.fit.score - second.fit.score >= 1200)) {
                const rid = String(top.raw.id || top.raw.scheme_id);
                nluResult.entities = { ...mergedEntities, entity_id: rid, scheme_id: rid, scheme_name: top.raw.name, record_type: 'Scheme', entityResolutionSource: 'recommendation_refinement', contextInherited: true };
                context.activeScheme = top.raw;
                context.context.recommendationCandidates = null;
                context.context.activeEntity = { type: 'scheme', id: rid };
            } else if (scored.length > 1) {
                const candidates = scored.slice(0, 6).map(x => ({ id: x.raw.id || x.raw.scheme_id, name: x.raw.name, type: 'scheme' }));
                return {
                    reply: lang === 'hi'
                        ? `आपकी दी हुई नई जानकारी के आधार पर ये योजनाएँ अभी भी प्रासंगिक हैं। कृपया इनमें से चुनें:\n${candidates.map((c,i)=>`${i+1}. ${c.name}`).join('\n')}`
                        : `Based on the new information, these schemes are still relevant. Please choose one:\n${candidates.map((c,i)=>`${i+1}. ${c.name}`).join('\n')}`,
                    mode: 'clarification_needed',
                    candidates,
                    score: 95,
                    updatedContext: { recommendationCandidates: candidates, activeEntities: candidates, pendingClarification: { kind: 'entity_selection', candidates, createdFrom: String(question || '').trim() }, recommendationQuery: originalText, recommendationEntities: mergedEntities }
                };
            }
        }
    }

    // Resolve numeric candidate selections before the generic ambiguity and
    // search layers. The candidate list is session state created from the two
    // canonical JSON datasets, so `2` means the second saved option—not a new
    // standalone search query or an amount-based question.
    const pendingSelection = context.context?.pendingClarification;
    if (pendingSelection?.kind === 'comparison_multi_selection' && Array.isArray(pendingSelection.groups)) {
        const rawSel = String(question || '').trim();
        const pickedIndexes = rawSel.split(/[,\s]+/).map(x => Number(x) - 1).filter(Number.isInteger);
        if (pickedIndexes.length === pendingSelection.groups.length) {
            const all = context.allSchemes || [...context.schemes, ...context.services];
            const selected = [];
            for (let gi = 0; gi < pendingSelection.groups.length; gi++) {
                const cand = pendingSelection.groups[gi]?.candidates?.[pickedIndexes[gi]];
                const rec = cand?.id ? all.find(r => String(r.id || r.scheme_id) === String(cand.id)) : null;
                if (!rec) { selected.length = 0; break; }
                selected.push(rec);
            }
            if (selected.length === pendingSelection.groups.length) {
                const fixed = Array.isArray(pendingSelection.fixedEntities) ? pendingSelection.fixedEntities : [];
                const fixedRecords = fixed.map(f => all.find(r => String(r.id || r.scheme_id) === String(f.id))).filter(Boolean);
                const compareRecords = [...selected, ...fixedRecords].filter((r,i,arr) => arr.findIndex(x => String(x.id || x.scheme_id) === String(r.id || r.scheme_id)) === i).slice(0, 3);
                if (compareRecords.length >= 2) {
                    const entities = { compare_entities: compareRecords.map(r => ({id:r.id || r.scheme_id,name:r.name,type:r.record_type || 'scheme'})), scheme1:compareRecords[0].name, scheme2:compareRecords[1].name };
                    const comparisonResult = await handleComparison({ ...nluResult, intent:'COMPARE_SCHEMES', entities }, lang, context);
                    if (comparisonResult) {
                        comparisonResult.updatedContext = { ...(updatedContext || {}), activeEntity:null, activeEntities:compareRecords.map(r => ({type:'scheme',id:r.id || r.scheme_id})), pendingClarification:null };
                        return comparisonResult;
                    }
                }
            }
        }
    }
    if (pendingSelection?.kind === 'comparison_entity_selection' && Array.isArray(pendingSelection.candidates)) {
        const selectionMatch = String(question || '').trim().match(/^(?:option\s*)?([1-9]\d*)$/i);
        if (selectionMatch) {
            const index = Number(selectionMatch[1]) - 1;
            const chosen = pendingSelection.candidates[index];
            const fixed = Array.isArray(pendingSelection.fixedEntities) ? pendingSelection.fixedEntities : [];
            if (chosen?.id && fixed.length) {
                const all = context.allSchemes || [...context.schemes, ...context.services];
                const selectedRecord = all.find(r => String(r.id || r.scheme_id) === String(chosen.id));
                const fixedRecords = fixed.map(f => all.find(r => String(r.id || r.scheme_id) === String(f.id))).filter(Boolean);
                if (selectedRecord && fixedRecords.length) {
                    const compareRecords = [selectedRecord, ...fixedRecords].filter((r, i, arr) => arr.findIndex(x => String(x.id || x.scheme_id) === String(r.id || r.scheme_id)) === i).slice(0, 3);
                    if (compareRecords.length >= 2) {
                        const entities = {
                            compare_entities: compareRecords.map(r => ({ id:r.id || r.scheme_id, name:r.name, type:r.record_type || 'scheme' })),
                            scheme1: compareRecords[0].name,
                            scheme2: compareRecords[1].name
                        };
                        const comparisonResult = await handleComparison({ ...nluResult, intent:'COMPARE_SCHEMES', entities }, lang, context);
                        if (comparisonResult) {
                            const resolvedContext = {
                                ...(updatedContext || {}),
                                activeEntity: null,
                                activeEntities: compareRecords.map(r => ({ type:'scheme', id:r.id || r.scheme_id })),
                                pendingClarification: null,
                                recommendationCandidates: null,
                                recommendationEntities: null,
                                calculationInputs: null
                            };
                            comparisonResult.updatedContext = { ...resolvedContext, ...(comparisonResult.updatedContext || {}) };
                            return comparisonResult;
                        }
                    }
                }
            }
        }
    }
    // Fail closed for clearly external/general-knowledge requests BEFORE any
    // session context can influence entity resolution. The check is generic;
    // it does not name or map any scheme.
    const earlyExternalQuery = /\b(?:bitcoin|crypto|cryptocurrency|python|javascript|constitution|current\s+prime\s+minister|stock\s+price|share\s+price|movie|football|cricket|weather|forecast)\b|संविधान|मौसम|बिटकॉइन|क्रिप्टो/i.test(String(question || ''));
    if (earlyExternalQuery) {
        return {
            reply: lang === 'hi'
                ? 'मेरे उपलब्ध schemes.json और services.json डेटा में इस प्रश्न का सत्यापित उत्तर उपलब्ध नहीं है।'
                : 'A verified answer to this question is not available in my current schemes.json and services.json data.',
            mode: 'data_unavailable',
            score: 100,
            updatedContext: {}
        };
    }

    if (pendingSelection?.kind === 'entity_selection' && Array.isArray(pendingSelection.candidates)) {
        const selectionMatch = String(question || '').trim().match(/^(?:option\s*)?([1-9]\d*)$/i);
        if (selectionMatch) {
            const index = Number(selectionMatch[1]) - 1;
            const chosen = pendingSelection.candidates[index];
            if (chosen?.id) {
                const selectedRecord = (context.allSchemes || [...context.schemes, ...context.services]).find(r => String(r.id || r.scheme_id) === String(chosen.id));
                if (selectedRecord) {
                    const selectedIsService = Boolean(selectedRecord._isService || selectedRecord.record_type === 'Service');
                    const createdFrom = String(pendingSelection.createdFrom || '').trim();
                    const selectedUpdatedContext = {
                        ...(updatedContext || {}),
                        activeEntity: { type: selectedIsService ? 'service' : 'scheme', id: selectedRecord.id || selectedRecord.scheme_id },
                        activeEntities: null,
                        pendingClarification: null,
                        recommendationCandidates: null,
                        recommendationEntities: null,
                        calculationInputs: null,
                        clarificationResumeLock: {
                            schemeId: selectedRecord.id || selectedRecord.scheme_id,
                            questionKey: normalizeClarificationQuestionKey(createdFrom),
                            createdFrom
                        }
                    };
                    context.context = { ...(context.context || {}), ...selectedUpdatedContext };
                    context.activeScheme = selectedIsService ? null : selectedRecord;

                    // Preserve the user's original task after scheme selection.
                    // Example: `mukhyamantri me 10 lakh chahiye` -> user picks
                    // MYSY -> continue with the already-supplied ₹10 lakh rather
                    // than dropping into a generic scheme-detail card. This is
                    // intentionally data-driven: no scheme IDs/names are hardcoded.
                    const hasFinancialFollowThrough =
                        /\b(?:loan|credit|funding|finance|paisa|amount|subsidy|grant|contribution|margin\s*money|share|hissa|kitna|kitni|लोन|ऋण|वित्त|पैसा|राशि|सब्सिडी|अनुदान|योगदान|मार्जिन|हिस्सा|कितना|कितनी)\b/i.test(createdFrom) ||
                        /\b\d+(?:[.,]\d+)?\s*(?:lakh|lac|crore)\b/i.test(createdFrom);
                    const hasExplicitAction =
                        /\b(?:calculate|calculation|compute|loan|subsidy|grant|funding|contribution|margin\s*money|kitna|kitni|paisa|amount)\b|गणना|लोन|सब्सिडी|अनुदान|फंडिंग|योगदान|मार्जिन|कितना|कितनी|पैसा|राशि/i.test(createdFrom);

                    if (!selectedIsService && hasFinancialFollowThrough && hasExplicitAction && createdFrom) {
                        // Re-assert the user's explicit selection into the resumed
                        // question so a generic family phrase cannot re-resolve to a
                        // different scheme. This is data-driven: the selected record
                        // name comes directly from the canonical registry.
                        const resumedQuestion = `${String(selectedRecord.name || '').trim()}: ${createdFrom}`.trim();
                        const resumeContext = {
                            ...context,
                            context: { ...(context.context || {}), ...selectedUpdatedContext, pendingClarification: null, activeEntity: selectedUpdatedContext.activeEntity },
                            activeScheme: selectedRecord
                        };
                        const resumedResult = await mainHandler(resumedQuestion, lang, resumeContext);
                        resumedResult.updatedContext = { ...(resumedResult.updatedContext || {}), clarificationResumeLock: selectedUpdatedContext.clarificationResumeLock };
                        return resumedResult;
                    }

                    const selectedResponse = selectedIsService
                        ? buildDetailedServiceResponse(selectedRecord, lang)
                        : buildDetailedSchemeResponse(selectedRecord, lang);
                    return {
                        ...selectedResponse,
                        mode: selectedIsService ? 'service_detail_full' : 'scheme_detail_full',
                        scheme: selectedRecord,
                        updatedContext: selectedUpdatedContext
                    };
                }
            }
        }
    }

    // Generic loan-document questions must resolve only to loan-bearing
    // schemes. Services such as Udyam Assist are not loan products merely
    // because their records contain document fields. Candidate data is derived
    // exclusively from the two canonical JSON datasets.
    const genericLoanDocsQuestion = /\b(?:loan|loans|credit|finance|funding|lending|ऋण|लोन|कर्ज|वित्त)\b/i.test(String(question || ''))
        && /\b(?:documents?|papers?|proof|kagaz|कागज|कागजात|दस्तावेज)\b/i.test(String(question || ''))
        && !nluResult.entities?.entity_id;
    if (genericLoanDocsQuestion) {
        const financialRecords = (context.schemes || []).filter(r => {
            const corpus = JSON.stringify(r).toLowerCase();
            return String(r.category || '').trim().toLowerCase() === 'credit assistance & facilitation'
                || /\b(?:loan|credit|funding|finance|lending)\b/i.test(String(r.name || '') + ' ' + String(r.description || '') + ' ' + String(r.purpose || ''));
        });
        const candidateMap = new Map();
        for (const r of financialRecords) {
            const id = String(r.id || r.scheme_id || '');
            if (id) candidateMap.set(id, { id, name: r.name || r.scheme_name || r.title, type:'scheme' });
        }
        const loanDocumentCandidates = [...candidateMap.values()].slice(0, 6);
        if (loanDocumentCandidates.length > 1) {
            const pendingClarification = { kind:'entity_selection', candidates:loanDocumentCandidates, createdFrom:String(question||'').trim() };
            return {
                reply: lang === 'hi'
                    ? `लोन से जुड़े दस्तावेज़ किस योजना के लिए चाहिए? कृपया नीचे से चुनें:
${loanDocumentCandidates.map((n,i)=>`${i+1}. ${n.name}`).join('\n')}`
                    : `Which loan scheme do you mean? Please choose one option:
${loanDocumentCandidates.map((n,i)=>`${i+1}. ${n.name}`).join('\n')}`,
                mode:'clarification_needed', candidates:loanDocumentCandidates, score:95,
                understanding: questionUnderstanding,
                updatedContext:{ pendingClarification }
            };
        }
    }




    // F9 URL AMBIGUITY FAIL-CLOSED GUARD
    // A URL-only/procedural sentence must never enter entity ambiguity.
    // Example:
    // "Visit the official portal: https://www.kviconline.gov.in."
    // This guard is intentionally registry-neutral and does not identify
    // any scheme/service from the URL itself.

    const f9UrlProceduralOnly = (() => {
        const text = String(question || '').normalize('NFKC').trim();
        const urls = text.match(new RegExp('https?://[^\\s<>()]+', 'gi')) || [];
        if (!urls.length) return false;

        const withoutUrls = text
            .replace(new RegExp('https?://[^\\s<>()]+', 'gi'), ' ')
            .replace(/[()[\\]{}.,:;!?]/g, ' ')
            .trim()
            .toLowerCase();

        if (!withoutUrls) return true;

        const genericWords = new Set([
            'visit', 'the', 'official', 'portal', 'website', 'url',
            'official portal', 'official website', 'official url',
            'link', 'please', 'see', 'this', 'that', 'is', 'at', 'on',
            'from', 'to', 'for', 'me', 'mein', 'par', 'pe', 'site',
            'open', 'go', 'check'
        ]);

        const tokens = withoutUrls
            .split(/\s+/)
            .map(x => x.trim())
            .filter(Boolean);

        return tokens.length > 0 && tokens.every(t => genericWords.has(t));
    })();

    if (
        f9UrlProceduralOnly &&
        nluResult.intent === 'AMBIGUOUS_SCHEME_MATCH' &&
        !nluResult.entities?.entity_id
    ) {
        nluResult.intent = 'ASK_PORTAL';
        nluResult.entities = {
            ...(nluResult.entities || {})
        };

        delete nluResult.entities.scheme_candidates;
        delete nluResult.entities.candidates;
        delete nluResult.entities.ambiguous_candidates;
        delete nluResult.entities.ambiguous_candidate_records;

        nluResult.plan = {
            ...(nluResult.plan || {}),
            slots: {
                ...(nluResult.plan?.slots || {}),
                entity: null,
                entity_name: null,
                requested_output: 'portal'
            }
        };

        return {
            reply: lang === 'hi'
                ? 'इस URL से कोई विशिष्ट योजना/सेवा स्पष्ट रूप से निर्धारित नहीं होती। कृपया योजना या सेवा का नाम बताइए।'
                : 'This URL does not identify a specific scheme or service. Please specify the scheme or service name.',
            mode: 'clarification_needed',
            score: 90,
            grounded: false,
            sourceAuthority: 'non-factual/system response',
            updatedContext
        };
    }

    // Resolve true ambiguity before later intent/fallback layers can hijack a
    // generic fragment. The resolver has already produced the JSON-backed
    // candidates, so asking the user is safer than silently selecting one.
    if (Array.isArray(nluResult.entities?.ambiguous_candidate_records) &&
        nluResult.entities.ambiguous_candidate_records.length > 1 &&
        !nluResult.entities?.entity_id &&
        !nluResult.entities?.is_dic_query &&
        !context.context?.activeEntity?.id &&
        !(context.context?.recommendationCandidates?.length) &&
        !(/\b(?:loan|credit|finance|funding|लोन|ऋण|वित्त|पैसा)\b/i.test(String(question || '')) && /\b(?:subsidy|grant|assistance|सब्सिडी|अनुदान|सहायता)\b/i.test(String(question || ''))) &&
        !['RECOMMEND_SCHEME','COMPARE_SCHEMES','DEFINE_CONCEPT'].includes(String(nluResult.intent || '').toUpperCase())) {
        const rawCandidates = nluResult.entities.ambiguous_candidate_records.slice(0, 6);
        const recommendedId = nluResult.entities?.ambiguous_recommended_id ? String(nluResult.entities.ambiguous_recommended_id) : (rawCandidates[0]?.id ? String(rawCandidates[0].id) : null);
        const candidates = rawCandidates.map(c => ({ id:c.id, name:c.name, type:c.type || 'scheme', ...(recommendedId && String(c.id) === recommendedId ? { recommended:true } : {}) }));
        const names = candidates.map(c=>c.name).filter(Boolean);
        const recommended = candidates.find(c => c.recommended === true);
        const pendingClarification = { kind:'entity_selection', candidates, createdFrom:String(question||'').trim() };
        return {
            reply: lang === 'hi'
                ? `${recommended?.name ? `आपके प्रश्न के उद्देश्य के आधार पर **${recommended.name}** सबसे प्रासंगिक दिख रही है;` : ''} फिर भी सही योजना चुनने के लिए नीचे से विकल्प चुनें:
${names.map((n,i)=>`${i+1}. ${n}`).join('\n')}`
                : `${recommended?.name ? `Based on your stated purpose, **${recommended.name}** appears most relevant;` : ''} please still choose the scheme you mean:
${names.map((n,i)=>`${i+1}. ${n}`).join('\n')}`,
            mode:'clarification_needed', candidates, score:90,
            understanding: questionUnderstanding,
            updatedContext:{ pendingClarification }
        };
    }

    // Canonical identity guard: prefer a record match from the record's own
    // id/name/short_name fields. Related keywords (e.g. TReDS listed inside
    // Udyam) are not allowed to hijack the entity. This also handles typos such
    // as `udyum registration` using the data record itself.
    const allRecordsForResolution = context.allSchemes || [...context.schemes, ...context.services];
    const normalizedQ = normalizeFamilyVariants(String(question || '').toLowerCase());

    // Refine a previous recommendation list before global retrieval. This is
    // deliberately generic: the candidate IDs and their factual attributes
    // come only from schemes.json/services.json, while the current user turn
    // supplies discriminators such as amount, sector, category or age.
    if (!context.context?.activeEntity?.id && Array.isArray(context.context?.recommendationCandidates) && context.context.recommendationCandidates.length) {
        const candidateIds = new Set(context.context.recommendationCandidates.map(c => String(c.id || c.scheme_id || '')));
        const candidateRecords = allRecordsForResolution.filter(r => candidateIds.has(String(r.id || r.scheme_id)) && !(r._isService || r.record_type === 'Service'));
        const discriminatorSignal = Boolean(
            nluResult.entities?.amount != null || nluResult.entities?.project_cost != null ||
            nluResult.entities?.sector || nluResult.entities?.user_category ||
            Number.isFinite(Number(nluResult.entities?.age)) ||
            /\b(?:lakh|lac|crore|budget|project|manufacturing|service|sector|category|sc|st|obc|woman|women|age)\b|लाख|करोड़|विनिर्माण|सेवा|श्रेणी|उम्र/i.test(String(question || ''))
        );
        if (candidateRecords.length && discriminatorSignal) {
            const originalRecommendationText = String(context.context?.recommendationQuery || context.context?.questionUnderstanding?.query || '');
            const refinementText = `${originalRecommendationText} ${question}`.trim();
            const mergedEntities = { ...context.context?.recommendationEntities, ...(nluResult.entities || {}) };
            const scored = candidateRecords.map(raw => ({ raw, fit: recommendationFit(raw, mergedEntities, refinementText) }))
                .filter(x => Number.isFinite(x.fit.score) && x.fit.score > -5000)
                .sort((a,b) => b.fit.score - a.fit.score);
            const top = scored[0];
            const second = scored[1];
            const clearlyPreferred = Boolean(top) && (!second || top.fit.score - second.fit.score >= 1200);
            if (clearlyPreferred) {
                const rid = String(top.raw.id || top.raw.scheme_id);
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: rid,
                    scheme_id: rid,
                    scheme_name: top.raw.name,
                    record_type: 'Scheme',
                    entityResolutionSource: 'recommendation_refinement',
                    contextInherited: true
                };
                context.activeScheme = top.raw;
                context.context.recommendationCandidates = null;
            } else if (scored.length > 1) {
                nluResult.intent = 'AMBIGUOUS_SCHEME_MATCH';
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    ambiguous_candidates: scored.slice(0, 6).map(x => x.raw.name),
                    ambiguous_candidate_records: scored.slice(0, 6).map(x => ({ id: x.raw.id || x.raw.scheme_id, name: x.raw.name, type: 'scheme' }))
                };
                updatedContext.recommendationCandidates = scored.slice(0, 6).map(x => ({ type: 'scheme', id: x.raw.id || x.raw.scheme_id }));
                updatedContext.pendingClarification = { kind: 'entity_selection', candidates: scored.slice(0, 6).map(x => ({ id: x.raw.id || x.raw.scheme_id, name: x.raw.name, type: 'scheme' })), createdFrom: String(question || '').trim() };
            }
        }
    }
    const rawQuestionText = String(question || '');
    const isWeatherQuery = /\b(?:weather|forecast|temperature|rain|बारिश|मौसम|तापमान)\b/i.test(String(question || ''));
    const isExternalGeneralKnowledgeQuery = /\b(?:bitcoin|crypto|cryptocurrency|python|javascript|constitution|current\s+prime\s+minister|stock\s+price|share\s+price|movie|football|cricket|weather|forecast)\b|संविधान|मौसम|बिटकॉइन|क्रिप्टो/i.test(String(question || ''));
    const hasFinancingAndSubsidyCue = /\b(?:loan|credit|finance|funding|लोन|ऋण|वित्त|पैसा)\b/i.test(String(question || '')) && /\b(?:subsidy|grant|assistance|सब्सिडी|अनुदान|सहायता)\b/i.test(String(question || ''));
    const hasExplicitFollowUpCue = /\b(?:isme|ismein|iske|iske liye|usme|uske|this|that|documents?|papers?|proof|apply|application|process|portal|website|url|subsidy|loan|calculate|calculation)\b|इसमें|इसमे|इसके|इसके लिए|उसमें|उसके|दस्तावेज|कागजात|आवेदन|प्रक्रिया|पोर्टल|सब्सिडी|लोन|गणना/i.test(String(question || ''));

    // A generic financing+subsidy request must outrank weak fuzzy matches and
    // go to the JSON-backed recommendation engine. Only an actually named
    // canonical record is allowed to keep entity-specific routing.
    if (hasFinancingAndSubsidyCue && nluResult.entities?.entity_id) {
        const matched = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        const identityValues = matched ? [matched.id, matched.short_name, matched.name, matched.name_hi].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim()) : [];
        const explicitlyNamed = identityValues.some(v => v.length >= 4 && normalizedQ.includes(v)) || identityValues.some(v => {
            const tokens = v.split(/\s+/).filter(t => t.length >= 3 && !directIdentityGeneric.has(t));
            if (tokens.length < 2) return false;
            const matched = tokens.filter(t => normalizedQ.includes(t)).length;
            return matched / tokens.length >= 0.75;
        });
        if (!explicitlyNamed) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), financingAndSubsidy: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }

    // Context-first follow-up inheritance. Prefer the session's active entity
    // for generic field questions (documents/process/portal/etc.). If the user
    // explicitly names another canonical record, that explicit identity wins.
    if (hasExplicitFollowUpCue && context.context?.activeEntity?.id) {
        const activeId = String(context.context.activeEntity.id);
        const activeType = context.context.activeEntity.type;
        const activeRecord = allRecordsForResolution?.find(r => String(r.id || r.scheme_id) === activeId);
        if (activeRecord) {
            const identityFields = (r) => [r.id, r.short_name, r.name, r.name_hi,
                ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])].filter(Boolean);
            const qLower = normalizedQ;
            const mentioned = allRecordsForResolution.filter(r => {
                return identityFields(r).some(v => {
                    const a = normalizeFamilyVariants(String(v).toLowerCase().trim());
                    return a.length >= 4 && qLower.includes(a);
                });
            });
            const explicitOther = mentioned.some(r => String(r.id || r.scheme_id) !== activeId);
            const activeMentioned = mentioned.some(r => String(r.id || r.scheme_id) === activeId);
            if (!explicitOther || activeMentioned) {
                nluResult.entities = nluResult.entities || {};
                nluResult.entities.entity_id = activeId;
                nluResult.entities.scheme_name = activeRecord.name;
                nluResult.entities.record_type = activeType || (activeRecord.record_type === 'Service' ? 'service' : 'scheme');
                nluResult.entities.contextInherited = !activeMentioned;
            }
        }
    }

    // Active-entity lock for calculation continuations: numeric/project-cost
    // follow-ups often omit words such as 'this'/'isme'. When a conversation has
    // an active canonical entity and the user has not explicitly named a different
    // canonical entity, keep the calculation bound to the active entity.
    const activeContinuationCue = /(?:project\s*cost|project\s*amount|investment|budget|cost|\b(?:\d+(?:[.,]\d+)?)\s*(?:lakh|lac|crore|करोड़|करोड़|लाख))|प्रोजेक्ट(?:\s+की)?\s*लागत|निवेश|बजट|लागत/i.test(String(question || ''));
    if (activeContinuationCue && context.context?.activeEntity?.id && !nluResult.entities?.entity_id) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        if (activeRecord) {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeId,
                scheme_id: activeId,
                scheme_name: activeRecord.name,
                record_type: context.context.activeEntity.type || (activeRecord.record_type === 'Service' ? 'service' : 'scheme'),
                contextInherited: true,
                entityResolutionSource: 'active_context_continuation'
            };
        }
    }

    // A financing + subsidy request with no named entity is a recommendation
    // request, not a request about a generic registration service. Keep the
    // target open and let the JSON-backed recommendation engine rank schemes.
    if (hasFinancingAndSubsidyCue && !nluResult.entities?.entity_id && !nluResult.entities?.scheme_name) {
        nluResult.intent = 'RECOMMEND_SCHEME';
        nluResult.entities = nluResult.entities || {};
        nluResult.entities.recommendation_context = { ...(nluResult.entities.recommendation_context || {}), financingAndSubsidy: true };
    }

    // Preserve an active calculation session before the generic domain-boundary gate.
    // A follow-up such as `general category + urban` contains no scheme name, but it
    // still belongs to the active canonical calculation when it supplies declared inputs.
    if (context.context?.activeEntity?.id && !nluResult.entities?.entity_id) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        const inputMention = activeRecord && (            hasActiveCalculationInputMention(question, activeRecord) ||
            nluResult.entities?.user_category ||
            /\b(?:urban|rural|manufacturing|service|general|special|sc|st|obc|woman|women)\b|शहरी|ग्रामीण|विनिर्माण|सेवा|सामान्य|विशेष|श्रेणी|महिला/i.test(String(question || ''))        );
        if (activeRecord?.calculation && inputMention) {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeId,
                scheme_id: activeId,
                scheme_name: activeRecord.name,
                record_type: activeRecord.record_type || (activeRecord._isService ? 'Service' : 'Scheme'),
                contextInherited: true,
                entityResolutionSource: 'active_context_input_followup'
            };
            nluResult.intent = 'CALCULATE';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['CALCULATE'], multiIntent: false };
        }
    }

    const hasGenericDomainEvidence = /\b(?:msme|mse|udyam|odop|scheme|yojana|loan|credit|subsidy|grant|funding|finance|financing|project|enterprise|entrepreneur|business|manufacturing|service|artisan|weaver|cluster|cfc|pmegp|mudra|employment|export|handloom|textile|bank|dpr|dpr)\b|एमएसएमई|उद्यम|ओडीओपी|योजना|लोन|ऋण|सब्सिडी|अनुदान|वित्त|परियोजना|व्यवसाय|उद्यमी|कारीगर|बुनकर|क्लस्टर|निर्यात|हथकरघा|बैंक/i.test(String(question || ''));
    const semConfidence = Number(nluResult.semantic?.confidence || 0);
    const planHasIntent = Array.isArray(nluResult.plan?.intents) && nluResult.plan.intents.length > 0;
    if (!nluResult.entities?.entity_id && !nluResult.entities?.scheme_name && semConfidence <= 0 && !planHasIntent && !hasGenericDomainEvidence) {
        return {
            reply: lang === 'hi'
                ? 'मेरे उपलब्ध schemes.json और services.json डेटा में इस प्रश्न का सत्यापित उत्तर उपलब्ध नहीं है।'
                : 'A verified answer to this question is not available in my current schemes.json and services.json data.',
            mode: 'data_unavailable',
            score: 100,
            updatedContext: {}
        };
    }

    if ((isWeatherQuery || isExternalGeneralKnowledgeQuery) && !nluResult.entities?.entity_id && !nluResult.entities?.scheme_name) {
        return {
            reply: lang === 'hi'
                ? 'मेरे उपलब्ध schemes.json और services.json डेटा में इस प्रश्न का सत्यापित उत्तर उपलब्ध नहीं है।'
                : 'A verified answer to this question is not available in my current schemes.json and services.json data.',
            mode: 'data_unavailable',
            score: 100,
            updatedContext: {}
        };
    }


    const specificRegistryRecordForCategoryQuery = questionUnderstanding?.entities?.specificSchemeId || questionUnderstanding?.entities?.specificServiceId
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(questionUnderstanding.entities.specificSchemeId || questionUnderstanding.entities.specificServiceId))
        : null;
    const categoryGenericIdentity = new Set(['sc','st','obc','ews','category','special','general','benefit','benefits','subsidy','grant','assistance','आरक्षित','विशेष','सामान्य','ओबीसी','एससी','एसटी','लाभ','सब्सिडी','अनुदान','सहायता']);
    const hasStrongSpecificIdentity = Boolean(specificRegistryRecordForCategoryQuery && [
        specificRegistryRecordForCategoryQuery.id,
        specificRegistryRecordForCategoryQuery.short_name,
        ...(Array.isArray(specificRegistryRecordForCategoryQuery.typo_variants) ? specificRegistryRecordForCategoryQuery.typo_variants : []),
        ...(Array.isArray(specificRegistryRecordForCategoryQuery.synonyms) ? specificRegistryRecordForCategoryQuery.synonyms : [])
    ].filter(Boolean).some(v => {
        const value = String(v).toLowerCase().normalize('NFKC').trim();
        if (categoryGenericIdentity.has(value)) return false;
        return value.length >= 3 && normalizedQ.includes(value);
    }));
    const deterministicCategoryEntity = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;

    // Determine whether the user explicitly named a concrete JSON identity.
    // Generic category terms (OBC/SC/ST/special/general) or concept records alone
    // are not sufficient to suppress the category-benefit clarification gate.
    const hasExplicitCanonicalCategoryIdentity = Boolean(
        (context.allSchemes || []).some(r => {
            if (!r || r.service_subtype === 'concept_definition') return false;
            const vals = [r.id, r.short_name, r.name, r.name_hi, ...(Array.isArray(r.typo_variants) ? r.typo_variants : []), ...(Array.isArray(r.synonyms) ? r.synonyms : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : [])]
                .filter(Boolean)
                .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            return vals.some(v => {
                if (!v || v.length < 3) return false;
                const tokens = v.split(/\s+/).filter(Boolean);
                if (tokens.length >= 2) {
                    const distinctive = tokens.filter(t => t.length >= 3 && !['scheme','yojana','policy','benefit','benefits','subsidy','grant','assistance','category','special','general'].includes(t));
                    if (!distinctive.length) return false;
                    const matched = distinctive.filter(t => normalizedQ.includes(t)).length;
                    return normalizedQ.includes(v) || (matched / distinctive.length >= 0.75);
                }
                return v.length >= 4 && !['obc','sc','st','ews','special','general','category','benefit','subsidy','grant','assistance'].includes(v) && normalizedQ.includes(v);
            });
        })
    );
    const hasDeterministicSpecificIdentity = Boolean(
        deterministicCategoryEntity &&
        deterministicCategoryEntity.service_subtype !== 'concept_definition' &&
        [deterministicCategoryEntity.id, deterministicCategoryEntity.name, deterministicCategoryEntity.name_hi, deterministicCategoryEntity.short_name]
            .filter(Boolean)
            .some(v => String(v).toLowerCase().normalize('NFKC').trim().length >= 3 && normalizedQ.includes(String(v).toLowerCase().normalize('NFKC').trim()))
    );
    const genericCategoryBenefitQuery = /\b(?:sc|st|obc|ews|category|special|general|आरक्षित|विशेष|सामान्य|ओबीसी|एससी|एसटी)\b/i.test(rawQuestionText)
        && /\b(?:benefit|benefits|extra|subsidy|grant|assistance|fayda|fayde|लाभ|फायदा|अतिरिक्त|सब्सिडी|अनुदान|सहायता)\b/i.test(rawQuestionText)
        && !hasExplicitCanonicalCategoryIdentity
        && !hasStrongSpecificIdentity
        && !hasDeterministicSpecificIdentity;
    if (genericCategoryBenefitQuery) {
        return {
            reply: lang === 'hi'
                ? 'कृपया बताइए कि आप किस योजना/सेवा की बात कर रहे हैं। SC/ST/OBC या किसी अन्य श्रेणी के लाभ योजना के अनुसार अलग हो सकते हैं; मैं केवल उसी योजना के JSON डेटा से सही जानकारी दूँगा।'
                : 'Please specify the scheme/service. Benefits for SC/ST/OBC or other categories can differ by scheme, and I will answer only from that scheme\'s JSON data.',
            mode: 'clarification_needed',
            score: 92,
            updatedContext: {}
        };
    }

    const genericWomenBenefitQuery = /\b(?:women|woman|female|महिला|महिलाओं|महिला उद्यमी|woman entrepreneur|women entrepreneur)\b/i.test(rawQuestionText) && /\b(?:benefit|benefits|extra|fayda|fayde|लाभ|फायदा|अतिरिक्त)\b/i.test(rawQuestionText) && !nluResult.entities?.entity_id && !nluResult.entities?.scheme_name;
    if (genericWomenBenefitQuery) {
        return {
            reply: lang === 'hi' ? 'महिला उद्यमियों के लिए लाभ योजना के अनुसार अलग हो सकते हैं। कृपया जिस योजना/सेवा के बारे में जानना है उसका नाम बताइए, ताकि मैं केवल वर्तमान JSON डेटा के आधार पर सही लाभ बता सकूँ।' : 'Benefits for women entrepreneurs can differ by scheme. Please specify the scheme/service so I can answer only from the current JSON data.',
            mode: 'clarification_needed',
            score: 90,
            updatedContext: {}
        };
    }

    // Data-native alias recovery for explicit typos/aliases. Only values that
    // already exist in the JSON records are considered; no domain knowledge is
    // introduced in JavaScript.
    let aliasRecord = null;
    let aliasScore = -Infinity;
    let fuzzyAliasRatio = 1;
    for (const r of allRecordsForResolution) {
        const aliases = [
            ...(Array.isArray(r.typo_variants) ? r.typo_variants : []),
            ...(Array.isArray(r.synonyms) ? r.synonyms : []),
            ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : [])
        ];
        for (const alias of aliases) {
            const a = String(alias || '').toLowerCase().normalize('NFKC').trim();
            if (a.length >= 4 && normalizedQ.includes(a)) {
                const score = a.length + (Array.isArray(r.typo_variants) && r.typo_variants.some(v => String(v).toLowerCase() === a) ? 500 : 0);
                if (score > aliasScore) { aliasScore = score; aliasRecord = r; }
            }
        }
    }

    // Data-native fuzzy alias recovery: compare only against aliases already
    // stored in the JSON. This handles real user typos such as `pmeegp` and
    // `mudrra` without introducing hard-coded scheme knowledge.
    if (!aliasRecord) {
        const levenshtein = (a, b) => {
            const dp = Array.from({length: b.length + 1}, (_, i) => i);
            for (let i = 1; i <= a.length; i++) {
                let prev = dp[0]; dp[0] = i;
                for (let j = 1; j <= b.length; j++) {
                    const cur = dp[j];
                    dp[j] = Math.min(dp[j] + 1, dp[j-1] + 1, prev + (a[i-1] === b[j-1] ? 0 : 1));
                    prev = cur;
                }
            }
            return dp[b.length];
        };
        const tokens = normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
        let best = null;
        for (const r of allRecordsForResolution) {
            // Fuzzy entity recovery deliberately uses only identity-bearing
            // fields from the canonical JSON record. Colloquial question text is
            // excluded because generic words such as `milega`/`loan` can create
            // false entity matches.
            const aliases = [r.id, r.short_name, r.name, r.name_hi, ...(Array.isArray(r.typo_variants) ? r.typo_variants : []), ...(Array.isArray(r.synonyms) ? r.synonyms : [])].filter(Boolean);
            const nonIdentityTokens = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','portal','application','registration','employment','generation','programme','program','prime','minister','india','government','central','state','micro','enterprise']);
            const aliasTokens = aliases.flatMap(value => String(value).toLowerCase().normalize('NFKC').split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 4 && !nonIdentityTokens.has(t)));
            for (const a of aliasTokens) {
                const distance = Math.min(...tokens.filter(t => t.length >= 4).map(t => levenshtein(t, a)));
                const ratio = distance / Math.max(a.length, 1);
                if (ratio <= 0.34 && (!best || ratio < best.ratio)) best = { r, ratio, alias: a };
            }
        }
        if (best) { aliasRecord = best.r; fuzzyAliasRatio = best.ratio; }
    }

    // For ambiguous records, rank using only fields already present in the
    // matching JSON records. This makes queries like "Udyam ke documents"
    // choose the record whose own common/related questions mention documents.
    let dataCueRecord = null;
    if (nluResult.entities?.ambiguous_candidate_records?.length) {
        const cue = /documents?|papers?|kagaz|कागजात|दस्तावेज/i.test(question) ? 'document'
            : /portal|website|url|वेबसाइट|पोर्टल/i.test(question) ? 'portal'
            : /process|apply|application|registration|आवेदन|प्रक्रिया|पंजीकरण/i.test(question) ? 'process'
            : null;
        if (cue) {
            const ranked = nluResult.entities.ambiguous_candidate_records.map(r => {
                const corpus = [
                    ...(Array.isArray(r.common_questions) ? r.common_questions : []),
                    ...(Array.isArray(r.related_questions) ? r.related_questions : []),
                    ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                    ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])
                ].join(' ').toLowerCase();
                let score = 0;
                if (cue === 'document' && /document|paper|kagaz|दस्तावेज|कागज/.test(corpus)) score += 1000;
                if (cue === 'portal' && (r.official_portal || r.go_link)) score += 100;
                if (cue === 'portal' && /portal|website|url|पोर्टल|वेबसाइट/.test(corpus)) score += 500;
                if (cue === 'process' && /apply|application|registration|process|आवेदन|पंजीकरण|प्रक्रिया/.test(corpus)) score += 700;
                const name = String(r.name || '').toLowerCase();
                const words = normalizedQ.split(/\s+/).filter(Boolean);
                for (const w of words) if (w.length >= 4 && name.includes(w)) score += 50;
                return { r, score };
            }).sort((a,b)=>b.score-a.score);
            if (ranked.length && ranked[0].score > (ranked[1]?.score || 0)) dataCueRecord = ranked[0].r;
        }
    }

    const parsedEntityRecord = nluResult.entities?.entity_id
        ? allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    // The deterministic understanding layer can identify a concrete JSON
    // record even when the lightweight parser also sees a generic concept term
    // such as `margin money`. Treat that record as explicit only when at least
    // one identity-bearing value from that same JSON record is actually present
    // in the current question. This lets `CM-YUVA 5 lakh margin money` stay
    // bound to CM-YUVA while preventing generic words from creating an entity.
    const understandingSpecificRecord = questionUnderstanding?.entities?.specificSchemeId || questionUnderstanding?.entities?.specificServiceId
        ? allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(questionUnderstanding.entities.specificSchemeId || questionUnderstanding.entities.specificServiceId))
        : null;
    const understandingIdentityEvidence = Boolean(understandingSpecificRecord && [
        understandingSpecificRecord.id, understandingSpecificRecord.short_name,
        understandingSpecificRecord.name, understandingSpecificRecord.name_hi,
        ...(Array.isArray(understandingSpecificRecord.typo_variants) ? understandingSpecificRecord.typo_variants : []),
        ...(Array.isArray(understandingSpecificRecord.synonyms) ? understandingSpecificRecord.synonyms : [])
    ].filter(Boolean).some(v => {
        const value = String(v).toLowerCase().normalize('NFKC').trim();
        return value.length >= 3 && normalizedQ.includes(value);
    }));
    const isDefinitionTurn = nluResult.intent === 'DEFINE_CONCEPT' || /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(question);

    if (isDefinitionTurn && !nluResult.plan?.multiIntent) {
        const resolvedConceptRecordV8 = nluResult.entities?.entity_id
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
            : null;
        const qV8 = String(question || '');
        const conceptModifierV8 = /(?:benefit|benefits|advantage|advantages|purpose|objective|meaning|definition|what\s+is|what\s+are|kya\s+hai|kya\s+he|kya\s+hota|ka\s+matlab|लाभ|फायदा|उद्देश्य|मतलब|अर्थ)/i.test(qV8);
        const excludesConcreteSchemeV8 = /\b(?:scheme|yojana|policy|programme|program)\b/i.test(qV8);
        const directCalcV8 = /\b(?:calculate|calculation|compute|subsidy|grant|loan|funding|contribution|share|kitna|kitni|project\s*(?:cost|amount))\b|गणना|सब्सिडी|अनुदान|फंडिंग|योगदान|हिस्सा|कितना|कितनी/i.test(qV8);
        if (resolvedConceptRecordV8?.service_subtype === 'concept_definition' && conceptModifierV8 && !excludesConcreteSchemeV8 && !directCalcV8) {
            const conceptResultV8 = await handleConceptDefinition(qV8, null, lang);
            if (conceptResultV8) {
                conceptResultV8.updatedContext = {
                    ...updatedContext,
                    activeEntity: { type: 'service', id: resolvedConceptRecordV8.id || resolvedConceptRecordV8.scheme_id },
                    activeEntities: null
                };
                return conceptResultV8;
            }
        }
    }
    const preferredDefinitionRecord = isDefinitionTurn ? searchRecord(question, allRecordsForResolution) : null;
    const usableParsedEntityRecord = (parsedEntityRecord?.service_subtype === 'concept_definition' && !isDefinitionTurn) ? null : parsedEntityRecord;
    // Exact concept-definition identity must outrank a related service record.
    // Example: `TReDS kya hai` must resolve to the dedicated TReDS concept record,
    // even though Udyam Registration legitimately contains TReDS as a related
    // access/keyword term. This remains registry-driven and is single-intent only.
    const exactConceptDefinitionMatches = isDefinitionTurn && !nluResult.plan?.multiIntent
        ? (context.allSchemes || []).filter(r => r?.service_subtype === 'concept_definition').map(r => {
            const aliases = [r.id, r.name, r.name_hi, r.short_name,
                ...(Array.isArray(r.keywords) ? r.keywords : []),
                ...(Array.isArray(r.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r.typo_variants) ? r.typo_variants : []),
                ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                .filter(Boolean)
                .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())
                .filter(v => v.length >= 3);
            const hit = aliases.filter(v => normalizedQ.includes(v)).sort((a,b) => b.length - a.length)[0];
            return hit ? { r, hit } : null;
        }).filter(Boolean)
        : [];
    const uniqueExactConceptDefinitionMatches = [...new Map(exactConceptDefinitionMatches.map(x => [String(x.r.id || x.r.scheme_id), x])).values()]
        .sort((a,b) => b.hit.length - a.hit.length);
    const conceptDefinitionRecord = uniqueExactConceptDefinitionMatches.length
        ? uniqueExactConceptDefinitionMatches[0].r
        : (preferredDefinitionRecord?.service_subtype === 'concept_definition' ? preferredDefinitionRecord : null);
    // A uniquely identified dedicated concept token in a definition turn is
    // authoritative. This prevents AI/legacy keyword matching from replacing
    // `TReDS` with a service such as Udyam Registration merely because Udyam's
    // metadata contains TReDS-related questions.
    const forceConceptDefinitionTurn = Boolean(
        isDefinitionTurn && conceptDefinitionRecord &&
        [conceptDefinitionRecord.id, conceptDefinitionRecord.name, conceptDefinitionRecord.name_hi, conceptDefinitionRecord.short_name]
            .filter(Boolean)
            .map(v => String(v).toLowerCase().normalize('NFKC').trim())
            .some(v => v.length >= 3 && normalizedQ.includes(v))
    );
    if (forceConceptDefinitionTurn) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: conceptDefinitionRecord.id || conceptDefinitionRecord.scheme_id,
            scheme_id: conceptDefinitionRecord.id || conceptDefinitionRecord.scheme_id,
            scheme_name: conceptDefinitionRecord.name,
            record_type: 'Service',
            entityResolutionSource: 'concept_definition_authoritative'
        };
        nluResult.intent = 'DEFINE_CONCEPT';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
    }

    // On definition questions, a unique multi-word canonical identity from the
    // current JSON corpus outranks a generic concept-definition record.
    // Example: `ODOP CFC kya hai?` should bind to the ODOP CFC scheme record,
    // while the one-token `CFC kya hai?` remains a concept-definition query.
    const definitionIdentityOwners = isDefinitionTurn ? (context.allSchemes || [])
        .filter(r => r?.service_subtype !== 'concept_definition')
        .flatMap(r => {
            const aliases = [r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                .filter(Boolean)
                .map(v => String(v).toLowerCase().normalize('NFKC').trim());
            const hits = aliases.filter(a => {
                const words = a.split(/\s+/).filter(Boolean);
                return words.length >= 2 && a.length >= 4 && normalizedQ.includes(a);
            });
            if (!hits.length) return [];
            const longest = hits.sort((a, b) => b.length - a.length)[0];
            return [{ r, alias: longest }];
        }) : [];
    const uniqueDefinitionIdentityOwners = [...new Map(definitionIdentityOwners.map(x => [String(x.r.id || x.r.scheme_id), x])).values()];
    // When multiple records share a generic multi-word phrase (e.g.
    // `margin money`), prefer a unique longest canonical alias from the same
    // registry rather than abandoning the concrete identity in favor of a
    // generic concept. Ties remain unresolved so ambiguity behavior is preserved.
    const topDefinitionAliasLength = uniqueDefinitionIdentityOwners.length
        ? Math.max(...uniqueDefinitionIdentityOwners.map(x => String(x.alias || '').length))
        : 0;
    const topDefinitionOwners = uniqueDefinitionIdentityOwners.filter(
        x => String(x.alias || '').length === topDefinitionAliasLength
    );
    const definitionIdentityRecord = topDefinitionOwners.length === 1 ? topDefinitionOwners[0].r : null;
    if (definitionIdentityRecord && conceptDefinitionRecord) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: definitionIdentityRecord.id || definitionIdentityRecord.scheme_id,
            scheme_id: definitionIdentityRecord.id || definitionIdentityRecord.scheme_id,
            scheme_name: definitionIdentityRecord.name,
            record_type: definitionIdentityRecord.record_type || (definitionIdentityRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'definition_identity'
        };
        nluResult.intent = 'INFO_GET';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
    }
    // Preserve an explicit entity resolved from the full query. A generic alias
    // such as "margin money" must never overwrite a stronger explicit entity
    // such as "CM-YUVA". Likewise, an unresolved ambiguity must remain an
    // ambiguity unless the requested field provides data-backed disambiguation.
    const strongFuzzyAliasRecord = aliasRecord && fuzzyAliasRatio <= 0.25 ? aliasRecord : null;

    // Dynamic exact identity: a unique canonical record name/ID/alias in the
    // current JSON corpus is stronger than broad semantic scoring. No scheme
    // IDs or names are hardcoded here.
    const directIdentityScores = allRecordsForResolution.map(r => {
        const values = [r.id, r.short_name, r.name, r.name_hi,
            ...(Array.isArray(r.typo_variants) ? r.typo_variants : []),
            ...(Array.isArray(r.synonyms) ? r.synonyms : []),
            ...(Array.isArray(r.keywords) ? r.keywords : []),
            ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
            ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])].filter(Boolean);
        let score = 0;
        let bestValue = '';
        const queryTokens = normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
        const distinctiveQueryTokens = queryTokens.filter(t => t.length >= 3 && !directIdentityGeneric.has(t));
        for (const v of values) {
            const a = String(v).toLowerCase().normalize('NFKC').trim();
            if (!a || a.length < 3) continue;
            const tokens = a.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
            const distinctive = tokens.filter(t => t.length >= 3 && !directIdentityGeneric.has(t));
            if (!distinctive.length) continue;
            // Exact canonical phrase/alias hits are deliberately much stronger
            // than broad semantic/search matches. This is dynamic: values come
            // only from the current JSON record and never from hardcoded scheme maps.
            if (normalizedQ.includes(a)) {
                const tokenCount = distinctive.length;
                // A multi-token canonical phrase is stronger than a shared
                // single-token keyword such as "powerloom". This lets a query
                // containing two distinctive terms (e.g. solar + powerloom)
                // select the record that owns both terms without hardcoded names.
                const phraseScore = tokenCount >= 2
                    ? 1200 + (tokenCount * 80) + a.length
                    : 400 + a.length;
                if (phraseScore > score) { score = phraseScore; bestValue = a; }
            }
            // For compound natural-language names such as "solar powerloom",
            // reward records whose own identity fields contain more distinctive
            // words from the user query. This resolves shared generic terms while
            // staying entirely data-driven.
            const overlap = new Set(distinctive.filter(t => distinctiveQueryTokens.includes(t))).size;
            if (overlap >= 2) {
                const overlapScore = overlap * 350 + Math.min(40, a.length / 10);
                if (overlapScore > score) { score = overlapScore; bestValue = a; }
            }
        }
        return { r, score, bestValue };
    }).filter(x => x.score > 0).sort((a,b) => b.score - a.score);

    const directIdentityTop = directIdentityScores[0] || null;
    const directIdentitySecond = directIdentityScores[1] || null;
    // A unique top canonical identity wins; an exact alias/name match must not
    // be displaced by a weak fuzzy match (e.g. "MSE-CDP" vs another INFRA record).
    const directIdentityRecord = directIdentityTop && (!directIdentitySecond || directIdentityTop.score > directIdentitySecond.score)
        ? directIdentityTop.r : null;
    // Explicit/identity matches outrank generic field-cue disambiguation.
    // Otherwise `MUDRA docs` can be hijacked by another record that happens to
    // mention documents more often.
    const identityAppears = (r) => r ? [r.id, r.short_name, r.name, r.name_hi].filter(Boolean).some(v => {
        const val = normalizeFamilyVariants(String(v).toLowerCase().trim());
        return val.length >= 3 && normalizedQ.includes(val);
    }) : false;
    const conceptIdentityDirect = identityAppears(conceptDefinitionRecord);
    // parseQuery itself is the canonical registry resolver. When it returns a
    // concrete entity+name for the current turn, trust that resolution as a
    // current-turn identity lock; later broad keyword scoring must not replace it.
    const parsedIdentityDirect = Boolean(parsedEntityRecord && nluResult.entities?.scheme_name);
    const parsedRecordIdentityEvidence = (record) => {
        if (!record) return false;
        const generic = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','portal','process','application','apply','documents','document','subsidy','grant','benefit','benefits','project','investment','manufacturing','powerloom','handloom','category','special','general','sc','st','obc','ews','age','eligibility','eligible','kya','hai','he','ka','ke','ki','mein','me']);
        const qTokens = normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
        const values = [record.id, record.short_name, record.name, record.name_hi,
            ...(Array.isArray(record.typo_variants) ? record.typo_variants : []),
            ...(Array.isArray(record.synonyms) ? record.synonyms : []),
            ...(Array.isArray(record.keywords) ? record.keywords : [])].filter(Boolean);
        for (const value of values) {
            const normalized = String(value).toLowerCase().normalize('NFKC').trim();
            if (normalized.length >= 3 && normalizedQ.includes(normalized) && !generic.has(normalized)) return true;
            const tokens = normalized.split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 3 && !generic.has(t));
            const overlap = new Set(tokens.filter(t => qTokens.includes(t))).size;
            if (overlap >= 2) return true;
        }
        return false;
    };
    const onlyConceptMatch = !!conceptDefinitionRecord && conceptIdentityDirect && (!parsedEntityRecord || parsedEntityRecord.service_subtype === 'concept_definition' || !parsedIdentityDirect);
    const pureConceptTurn = isDefinitionTurn && onlyConceptMatch && !definitionIdentityRecord;
    // Age + new-business wording is a recommendation request unless the user
    // explicitly named a canonical JSON entity in the current turn. Do not let
    // generic eligibility/profile fields cause an arbitrary scheme to be selected.
    const explicitSchemeMentionForRecommendation = Boolean(directIdentityRecord || parsedIdentityDirect || questionUnderstanding?.entities?.specificSchemeId || questionUnderstanding?.entities?.specificServiceId);
    const openAgeRecommendation = Boolean(nluResult.entities?.ask_age_based_recommendation && !explicitSchemeMentionForRecommendation);
    if (openAgeRecommendation) {
        nluResult.intent = 'RECOMMEND_SCHEME';
        delete nluResult.entities.entity_id;
        delete nluResult.entities.scheme_name;
        delete nluResult.entities.record_type;
        delete nluResult.entities.ambiguous_candidates;
        delete nluResult.entities.ambiguous_candidate_records;
        delete nluResult.entities.ambiguous_candidate_records;
    }

    const fuzzyIdentityIsExplicit = (() => {
        const candidate = strongFuzzyAliasRecord || (aliasRecord && fuzzyAliasRatio <= 0.25 ? aliasRecord : null);
        if (!candidate) return false;
        const generic = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','portal','website','url','application','apply','process','procedure','documents','document','papers','proof','official','registration','eligibility','eligible','subsidy','grant','assistance','project','investment','manufacturing','service','category','age','general','special','urban','rural','location','area','शहरी','ग्रामीण','स्थान','क्षेत्र','सामान्य','विशेष','श्रेणी','kaise','kese','kesse','kahan','kaha','what','how','which','this','that','isme','ismein','iske','liye','me','mein','kya','hai','he','kitna','kitni','milega','chahiye']);
        const qTokens = normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 4 && !generic.has(t));
        const identityValues = [candidate.id, candidate.short_name, candidate.name, candidate.name_hi,
            ...(Array.isArray(candidate.typo_variants) ? candidate.typo_variants : []),
            ...(Array.isArray(candidate.synonyms) ? candidate.synonyms : [])].filter(Boolean);
        const identityTokens = identityValues.flatMap(v => String(v).toLowerCase().normalize('NFKC').split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 4 && !generic.has(t)));
        if (!qTokens.length || !identityTokens.length) return false;
        const distance = (a, b) => {
            const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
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
        return qTokens.some(qt => identityTokens.some(it => {
            if (qt === it) return true;
            if (qt.length < 5 || it.length < 5) return false;
            return distance(qt, it) / Math.max(qt.length, it.length) <= 0.25;
        }));
    })();
    const parsedIdentityIsActuallyNamed = Boolean(parsedIdentityDirect && parsedRecordIdentityEvidence(parsedEntityRecord));
    const normalizedIdentityMatch = (value) => String(value || '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[^a-z0-9\u0900-\u097f]+/gi, ' ')
        .trim();
    const directIdentityAliasIsActuallyNamed = Boolean(
        directIdentityRecord && directIdentityTop?.bestValue &&
        normalizedIdentityMatch(normalizedQ).includes(normalizedIdentityMatch(directIdentityTop.bestValue))
    );
    const currentTurnHasExplicitIdentity = Boolean(
        parsedIdentityIsActuallyNamed ||
        directIdentityAliasIsActuallyNamed ||
        fuzzyIdentityIsExplicit
    );
    const parsedExplicitRecord = parsedIdentityIsActuallyNamed ? parsedEntityRecord : null;
    // A direct identity match may be an alias/short_name/ID (e.g. `PMEGP`)
    // rather than the full canonical name, so canonical-name substring matching
    // alone is not sufficient to recognize an explicit entity mention.
    const directIdentityIsActuallyNamed = Boolean(
        directIdentityAliasIsActuallyNamed
    );
    const directRecordIsActuallyNamedForSelection = Boolean(directIdentityRecord && directIdentityIsActuallyNamed);
    const parsedIdentityIsActuallyNamedOrDirect = Boolean(parsedIdentityIsActuallyNamed || directIdentityIsActuallyNamed);
    const strongerUnderstandingIdentity = Boolean(understandingIdentityEvidence && understandingSpecificRecord?.service_subtype !== 'concept_definition');
    const directIdentityWouldBeGenericConcept = Boolean(directIdentityRecord?.service_subtype === 'concept_definition');
    if (directIdentityIsActuallyNamed && !forceConceptDefinitionTurn && !(strongerUnderstandingIdentity && directIdentityWouldBeGenericConcept)) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: directIdentityRecord.id || directIdentityRecord.scheme_id,
            scheme_name: directIdentityRecord.name,
            record_type: directIdentityRecord.record_type || (directIdentityRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'direct'
        };
    }
    let explicitDataRecord;
    if (forceConceptDefinitionTurn) {
        explicitDataRecord = conceptDefinitionRecord;
    } else if (pureConceptTurn) {
        explicitDataRecord = conceptDefinitionRecord;
    } else if (openAgeRecommendation) {
        explicitDataRecord = null;
    } else if (context.context?.activeEntity?.id && !parsedIdentityIsActuallyNamedOrDirect && !fuzzyIdentityIsExplicit && !understandingIdentityEvidence) {
        explicitDataRecord = null;
    } else if (understandingIdentityEvidence && understandingSpecificRecord?.service_subtype !== 'concept_definition') {
        explicitDataRecord = understandingSpecificRecord;
    } else if (parsedExplicitRecord) {
        explicitDataRecord = parsedExplicitRecord;
    } else if (directRecordIsActuallyNamedForSelection) {
        explicitDataRecord = directIdentityRecord;
    } else if (usableParsedEntityRecord && usableParsedEntityRecord.record_type !== 'Service' && parsedIdentityIsActuallyNamedOrDirect) {
        explicitDataRecord = usableParsedEntityRecord;
    } else if (fuzzyIdentityIsExplicit) {
        explicitDataRecord = strongFuzzyAliasRecord;
    } else {
        explicitDataRecord = null;
    }


    const activeEntityAtTurnStart = context.context?.activeEntity?.id ? String(context.context.activeEntity.id) : null;
    // When a session already has an active entity, an unlabeled follow-up must
    // not acquire a new record from global keyword search. A new entity may still
    // be selected later through the data-native direct/fuzzy identity resolver.
    // Once a conversation has an active entity, generic field cues such as
    // `manufacturing`, `loan`, `subsidy`, etc. must not replace it with another
    // JSON record. Only explicit current-turn identity evidence may switch the
    // canonical record. Data-cue/global search is therefore allowed only when
    // the turn is not already bound to an active entity.
    let canonicalRecord = explicitDataRecord || (
        (!activeEntityAtTurnStart || currentTurnHasExplicitIdentity) ? dataCueRecord : null
    ) || (
        !activeEntityAtTurnStart &&
        !nluResult.entities?.ambiguous_candidates?.length &&
        nluResult.intent !== 'RECOMMEND_SCHEME'
            ? searchRecord(question, allRecordsForResolution)
            : null
    );

    // An explicit definition-registry identity is stronger than a generic
    // concept-definition match produced by later search/canonical passes.
    if (nluResult.entities?.entityResolutionSource === 'definition_registry' && nluResult.entities?.entity_id) {
        const definitionBoundRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        if (definitionBoundRecord && definitionBoundRecord.service_subtype !== 'concept_definition') {
            canonicalRecord = definitionBoundRecord;
        }
    }

    if (directRecordIsActuallyNamedForSelection) {
        nluResult.entities = { ...(nluResult.entities || {}), entity_id: directIdentityRecord.id || directIdentityRecord.scheme_id, scheme_name: directIdentityRecord.name, record_type: directIdentityRecord.record_type || (directIdentityRecord._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'direct' };
    } else if (strongFuzzyAliasRecord && fuzzyIdentityIsExplicit && !openAgeRecommendation) {
        nluResult.entities = { ...(nluResult.entities || {}), entity_id: strongFuzzyAliasRecord.id || strongFuzzyAliasRecord.scheme_id, scheme_name: strongFuzzyAliasRecord.name, record_type: strongFuzzyAliasRecord.record_type || (strongFuzzyAliasRecord._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'fuzzy' };
    }

    // Re-apply financing+subsidy priority after canonical search. A generic
    // query may otherwise acquire a weak entity from searchRecord() and get
    // incorrectly routed into that record's calculation/details path.
    if (hasFinancingAndSubsidyCue) {
        const explicitlyNamedRecord = allRecordsForResolution.some(r => {
            const vals = [r.id, r.short_name, r.name, r.name_hi].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim());
            return vals.some(v => v.length >= 4 && normalizedQ.includes(v));
        });
        if (!explicitlyNamedRecord) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), financingAndSubsidy: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }


    // Fail safely on unresolved multi-record generic questions. If the user has
    // not named/selected a concrete record, never let a later process/calculation
    // fallback silently choose one scheme from shared words such as `loan`,
    // `handloom`, or `powerloom`.
    if (nluResult.entities?.ambiguous_candidates?.length > 1 &&
        !nluResult.entities?.entity_id &&
        !(/\b(?:loan|credit|finance|funding|लोन|ऋण|वित्त|पैसा)\b/i.test(String(question || '')) && /\b(?:subsidy|grant|assistance|सब्सिडी|अनुदान|सहायता)\b/i.test(String(question || ''))) &&
        !['RECOMMEND_SCHEME','COMPARE_SCHEMES','DEFINE_CONCEPT'].includes(String(nluResult.intent || '').toUpperCase())) {
        nluResult.intent = 'AMBIGUOUS_SCHEME_MATCH';
    }

    // Dedicated concept records must win before the generic field/detail
    // renderer. This is a data-driven rule based on service_subtype, not a list
    // of hardcoded concept names.
    if (canonicalRecord?.service_subtype === 'concept_definition' && isDefinitionTurn && !nluResult.entities?.definition_registry_lock) {
        nluResult.intent = 'DEFINE_CONCEPT';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
    }

    if (canonicalRecord) {
        if (canonicalRecord.service_subtype === 'concept_definition' && isDefinitionTurn && !nluResult.entities?.definition_registry_lock) {
            nluResult.intent = 'DEFINE_CONCEPT';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
        }
        // A strong data-native typo match is an explicit entity resolution.
        // When the user asks how to apply / how to get it, route directly to
        // that record's process instead of falling into generic recommendation.
        if (strongFuzzyAliasRecord && canonicalRecord.id === strongFuzzyAliasRecord.id &&
            /\b(?:how|kaise|kese|kesse|kesega|kessega|kaisega|apply|application|process|procedure|milega|milaga|milega)\b|कैसे|आवेदन|प्रक्रिया/i.test(question) &&
            !/\b(?:subsidy|calculate|calculation|kitna|kitni)\b|सब्सिडी|गणना|कितना|कितनी/i.test(question)) {
            nluResult.intent = 'ASK_PROCESS';
        }
        if (canonicalRecord.service_subtype === 'concept_definition' && /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(question) && !/\b(?:scheme|yojana|policy)\b/i.test(question)) {
            nluResult.intent = 'DEFINE_CONCEPT';
        }
        nluResult.entities = nluResult.entities || {};
        nluResult.entities.entity_id = canonicalRecord.id || canonicalRecord.scheme_id;
        nluResult.entities.record_type = canonicalRecord.record_type || (canonicalRecord._isService ? 'Service' : 'Scheme');
        nluResult.entities.scheme_name = canonicalRecord.name;
        if (!nluResult.entities.entityResolutionSource) {
            nluResult.entities.entityResolutionSource = canonicalRecord === directIdentityRecord ? 'direct' : (canonicalRecord === strongFuzzyAliasRecord ? 'fuzzy' : 'search');
        }
        // Strong field-intent override after entity resolution. Once a concrete
        // JSON record is known, `MUDRA docs` must mean that record's documents,
        // not the record's generic overview.
        if (/\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(question)) nluResult.intent = 'LIST_DOCUMENTS';
        else if (/\b(?:official\s+portal|portal|website|url)\b|पोर्टल|वेबसाइट/i.test(question)) nluResult.intent = 'ASK_PORTAL';
        else if (/\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein)\b|आवेदन|प्रक्रिया|पंजीकरण/i.test(question) && !/\b(?:subsidy|calculate|calculation|kitna|kitni)\b|सब्सिडी|गणना/i.test(question)) nluResult.intent = 'ASK_PROCESS';
        delete nluResult.entities.ambiguous_candidates;
        delete nluResult.entities.ambiguous_candidate_records;
    } else if (nluResult.entities?.entity_id) {
        const current = (context.allSchemes || [...context.schemes, ...context.services]).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        const primaryText = [current?.id, current?.name, current?.name_hi, current?.short_name].filter(Boolean).join(' ').toLowerCase();
        const normalizedQuestion = String(question || '').toLowerCase();
        const identityWords = primaryText.split(/\s+/).filter(w => w.length >= 4 && !['scheme','yojana','portal','registration','service'].includes(w));
        const identityGrounded = identityWords.some(w => normalizedQuestion.includes(w));
        if (!identityGrounded) {
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }

    // AI/deterministic understanding is authoritative for whether this is even
    // a scheme/service question. Prevent the broader legacy parser from turning
    // unrelated text into a recommendation.
    if ((nluResult.intent === 'UNKNOWN' || nluResult.intent === 'LOW_CONFIDENCE_CATEGORY_QUERY') &&
        questionUnderstanding?.intent === 'LOW_CONFIDENCE_CATEGORY_QUERY' &&
        !nluResult.entities?.entity_id &&
        !nluResult.entities?.scheme_name &&
        nluResult.intent !== 'DEFINE_CONCEPT' &&
        nluResult.intent !== 'CALCULATE' &&
        nluResult.intent !== 'AMBIGUOUS_SCHEME_MATCH' &&
        !questionUnderstanding?.entities?.specificSchemeId &&
        !questionUnderstanding?.entities?.purpose &&
        !questionUnderstanding?.entities?.sector &&
        questionUnderstanding?.entities?.amount == null &&
        !questionUnderstanding?.entities?.ageOnly) {
        nluResult.intent = 'LOW_CONFIDENCE_CATEGORY_QUERY';
    }

    if (hadPendingClarification && nluResult.intent !== 'AMBIGUOUS_SCHEME_MATCH') {
        updatedContext.pendingClarification = null;
    }

    if (nluResult.entities.user_name_to_set) {
        updatedContext.userProfile = { ...updatedContext.userProfile, name: nluResult.entities.user_name_to_set };
    }
    if (nluResult.entities.user_district_to_set) {
        const validatedDistrict = findDistrict(nluResult.entities.user_district_to_set, context.services || []);
        if (validatedDistrict) {
            updatedContext.userProfile = { ...updatedContext.userProfile, district: validatedDistrict.name };
        }
    }
    if (nluResult.entities.age != null) {
        updatedContext.userProfile = { ...updatedContext.userProfile, age: Number(nluResult.entities.age) };
    }
    if (nluResult.entities.experience_years != null) {
        updatedContext.userProfile = { ...updatedContext.userProfile, experience_years: Number(nluResult.entities.experience_years) };
    }
    if (nluResult.entities.user_category) {
        updatedContext.userProfile = { ...updatedContext.userProfile, category: nluResult.entities.user_category };
    }

    const currentProfile = { ...(context.context?.userProfile || {}), ...(updatedContext.userProfile || {}) };
    updatedContext.userProfile = currentProfile;

    // Profile-view must never be hijacked by an active scheme/entity.
    if (nluResult.intent === 'PROFILE_VIEW') {
        const hasData = Object.values(currentProfile).some(v => v !== null && v !== undefined && v !== '');
        const wantsNameOnly = questionUnderstanding?.profileField === 'name';
        if (wantsNameOnly) {
            const nameReply = currentProfile.name
                ? (lang === 'hi' ? `आपका नाम **${currentProfile.name}** है।` : `Your name is **${currentProfile.name}**.`)
                : (lang === 'hi' ? 'अभी आपका नाम प्रोफाइल में सेव नहीं है।' : 'Your name is not saved in the profile yet.');
            return { reply: nameReply, mode: 'profile_view', profileField: 'name', score: 100, understanding: questionUnderstanding, updatedContext: { userProfile: currentProfile } };
        }
        const reply = lang === 'hi'
          ? (hasData
              ? `आपकी वर्तमान प्रोफाइल:\n\n- **नाम:** ${currentProfile.name || 'उपलब्ध नहीं'}\n- **जिला:** ${currentProfile.district || 'उपलब्ध नहीं'}\n- **उम्र:** ${currentProfile.age != null ? currentProfile.age + ' वर्ष' : 'उपलब्ध नहीं'}\n- **अनुभव:** ${currentProfile.experience_years != null ? currentProfile.experience_years + ' वर्ष' : 'उपलब्ध नहीं'}\n- **श्रेणी:** ${currentProfile.category || 'उपलब्ध नहीं'}`
              : 'अभी आपकी प्रोफाइल में कोई विवरण सेव नहीं है।')
          : (hasData
              ? `Your current profile:\n\n- **Name:** ${currentProfile.name || 'Not set'}\n- **District:** ${currentProfile.district || 'Not set'}\n- **Age:** ${currentProfile.age != null ? currentProfile.age + ' years' : 'Not set'}\n- **Experience:** ${currentProfile.experience_years != null ? currentProfile.experience_years + ' years' : 'Not set'}\n- **Category:** ${currentProfile.category || 'Not set'}`
              : 'No profile details are currently saved.');
        return { reply, mode: 'profile_view', score: 100, updatedContext: { userProfile: currentProfile } };
    }

    if (nluResult.intent === 'CALCULATION_CLARIFICATION') {
        return {
            reply: lang === 'hi'
                ? 'किस योजना/योजना-नियम के अनुसार गणना करनी है, कृपया उसका नाम बताइए। केवल राशि बताने से सही गणना नहीं की जा सकती।'
                : 'Please tell me which scheme or scheme rule you want the calculation for. An amount alone is not enough to choose the correct calculation.',
            mode: 'clarification_needed',
            clarificationType: 'calculation_target',
            score: 95,
            understanding: questionUnderstanding,
            updatedContext: updatedContext
        };
    }

    if (nluResult.intent === 'FINANCING_CLARIFICATION') {
        const amount = nluResult.entities?.amount != null ? Number(nluResult.entities.amount) : null;
        const amountText = Number.isFinite(amount) ? `₹${amount} lakh` : 'the requested amount';
        const displayName = currentProfile?.name ? ` ${currentProfile.name}` : '';
        return {
            reply: lang === 'hi'
                ? `${displayName ? currentProfile.name + ' जी, ' : ''}${amountText} के loan के लिए सही योजना चुनने हेतु मुझे loan का उद्देश्य बताइए—जैसे नया business, existing business expansion, manufacturing, service, powerloom/handloom या कोई दूसरा काम।`
                : `To identify the right financing option for ${amountText}, please tell me what the loan is for—for example a new business, expansion of an existing business, manufacturing, services, powerloom/handloom, or another purpose.`,
            mode: 'clarification_needed',
            clarificationType: 'financing_purpose',
            score: 95,
            understanding: questionUnderstanding,
            updatedContext: { ...updatedContext, pendingClarification: { type: 'financing_purpose', amount: amount ?? null } }
        };
    }

    // Profile updates must be acknowledged before any scheme/entity search.
    if (nluResult.intent === 'PROFILE_UPDATE') {
        const ackReply = lang === 'hi' ? 'ठीक है! आपकी प्रोफाइल जानकारी सेव कर ली गई है।' : 'Done! Your profile details have been saved.';
        return { reply: ackReply, mode: 'profile_ack', understanding: questionUnderstanding, updatedContext: { userProfile: currentProfile } };
    }

    // ============================================================
    // 🔥 STEP 2: Handle high-priority, non-scheme queries (DIC)
    // ============================================================
    if (nluResult.entities.is_dic_query) {
        const sessionContext = { ...context.context, ...updatedContext };
        const dicResult = handleDicQuery(question, { ...sessionContext, services: context.services || [] }, lang);
        dicResult.updatedContext = updatedContext;
        return dicResult;
    }

    // ============================================================
    // 🔥 STEP 3: Handle conversational follow-ups
    // ============================================================
    let followUpResult = null;

    // Explicit current-turn entity identity always wins over the previous
    // conversation entity. This is deliberately generic: the identity comes
    // from the canonical JSON registry, not from hardcoded scheme names.
    const activeEntityIdBeforeTurn = (context.context?.activeEntity?.id || context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id) ? String(context.context.activeEntity?.id || context.context.calculationInputs?.entity_id || context.context.calculationInputs?.scheme_id) : null;
    const explicitCurrentEntityId = nluResult.entities?.entity_id ? String(nluResult.entities.entity_id) : null;
    const explicitSwitchSource = String(nluResult.entities?.entityResolutionSource || '').toLowerCase();
    const hasExplicitCurrentEntityForAmbiguity = Boolean(currentTurnHasExplicitIdentity || explicitCurrentEntityId);

    // A new subject that is itself ambiguous must supersede stale session
    // calculation context. Example: after an MSE-CDP calculation,
    // `handloom me subsidy kitni` refers to multiple handloom-related records
    // and must ask the user to choose rather than continuing the old CFC
    // calculation. Only trigger when the current turn contains a distinctive
    // candidate-derived identity signal; generic follow-ups such as `subsidy
    // kitni` remain attached to the active scheme.
    const activeHasStaleContext = Boolean(activeEntityIdBeforeTurn);

    // Detect a genuinely new domain subject even when the understanding layer
    // classifies the turn as CALCULATE/RECOMMEND_SCHEME instead of exposing an
    // ambiguous candidate list. This remains data-driven: candidate evidence
    // comes only from the canonical records' names, aliases, keywords, and
    // sectors. It prevents an old calculation (e.g. an infrastructure CFC)
    // from swallowing a new ambiguous handloom/powerloom question.
    const genericSubjectWords = new Set([
        'subsidy','grant','assistance','loan','loans','credit','finance','funding',
        'business','scheme','yojana','policy','project','investment','cost','amount',
        'calculate','calculation','compute','money','paisa','kitna','kitni','how',
        'what','which','for','me','mein','mai','mujhe','please','hai','he','ka','ke','ki',
        'subsidised','subsidized','सबसिडी','सब्सिडी','अनुदान','सहायता','लोन','ऋण',
        'वित्त','फंडिंग','पैसा','राशि','कितना','कितनी','योजना','परियोजना','निवेश','लागत'
    ]);
    const subjectTokens = String(question || '').toLowerCase().normalize('NFKC')
        .split(/[^a-z0-9\u0900-\u097f]+/i)
        .filter(t => t.length >= 4 && !genericSubjectWords.has(t));
    const subjectCandidateMap = new Map();
    for (const token of subjectTokens) {
        for (const r of (context.allSchemes || [])) {
            const values = [
                r?.id, r?.short_name, r?.name, r?.name_hi,
                ...(Array.isArray(r?.keywords) ? r.keywords : []),
                ...(Array.isArray(r?.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r?.colloquial_searches) ? r.colloquial_searches : []),
                ...(Array.isArray(r?.hinglish_queries) ? r.hinglish_queries : []),
                r?.sector, r?.sector_hi
            ].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC'));
            if (values.some(v => v.split(/[^a-z0-9\u0900-\u097f]+/i).includes(token) || v.includes(token))) {
                const id = String(r.id || r.scheme_id || '');
                if (!id) continue;
                subjectCandidateMap.set(id, r);
            }
        }
    }
    const subjectCandidates = [...subjectCandidateMap.values()];
    const activeRecordForSubjectShift = activeEntityIdBeforeTurn
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(activeEntityIdBeforeTurn))
        : null;
    const activeSearchText = activeRecordForSubjectShift
        ? [activeRecordForSubjectShift.id, activeRecordForSubjectShift.short_name, activeRecordForSubjectShift.name,
            activeRecordForSubjectShift.name_hi,
            ...(Array.isArray(activeRecordForSubjectShift.keywords) ? activeRecordForSubjectShift.keywords : []),
            ...(Array.isArray(activeRecordForSubjectShift.sector) ? activeRecordForSubjectShift.sector : [activeRecordForSubjectShift.sector])]
            .filter(Boolean).join(' ').toLowerCase().normalize('NFKC')
        : '';
    const newSubjectEvidence = subjectTokens.some(t => !genericSubjectWords.has(t) && activeSearchText.split(/[^a-z0-9\u0900-\u097f]+/i).includes(t));
    const distinctSubjectAppearsNew = subjectCandidates.length > 1 && subjectTokens.length > 0 && !newSubjectEvidence;
    const semanticNewSubject = String(nluResult.entities?.sector || '').trim() &&
        String(nluResult.entities.sector).toLowerCase() !== String(activeRecordForSubjectShift?.sector || '').toLowerCase() &&
        subjectCandidates.length > 1;
    const shouldClearStaleContextForNewAmbiguousSubject = activeHasStaleContext &&
        !hasExplicitCurrentEntityForAmbiguity &&
        (distinctSubjectAppearsNew || semanticNewSubject) &&
        !/^(?:subsidy|grant|loan|credit|finance|funding|calculate|calculation|amount|paisa|राशि|सब्सिडी|अनुदान|लोन|गणना|कितना|कितनी)\s*(?:kitni|kitna|hai|he|milega|milegi)?[?\s]*$/i.test(String(question || '').trim());

    if (shouldClearStaleContextForNewAmbiguousSubject) {
        const candidates = subjectCandidates.slice(0, 6).map(r => ({ id: r.id || r.scheme_id, name: r.name || r.scheme_name || r.title, type: r.type || r.record_type || 'scheme' }));
        const pendingClarification = { kind: 'entity_selection', candidates, createdFrom: String(question || '').trim() };
        return {
            reply: lang === 'hi'
                ? `आपके प्रश्न से कई संबंधित योजनाएँ मिल रही हैं। कृपया सही योजना चुनें:\n${candidates.map((c,i)=>`${i+1}. ${c.name}`).join('\n')}`
                : `Your question matches multiple related schemes. Please choose the relevant scheme:\n${candidates.map((c,i)=>`${i+1}. ${c.name}`).join('\n')}`,
            mode: 'clarification_needed', candidates, score: 95,
            understanding: questionUnderstanding,
            updatedContext: { ...updatedContext, activeEntity: null, calculationInputs: null, pendingClarification }
        };
    }

    // A parsed entity is not automatically a user-selected identity. Generic
    // words such as `manufacturing`, `service`, `loan`, `subsidy`, `age`, etc.
    // may cause the broad parser to attach a low-confidence record. When the
    // session already has an active record and the current turn contains no
    // explicit JSON identity evidence, discard only that weak entity binding so
    // the turn stays on the active record. Real names/aliases/typos such as
    // `mudrra` still pass through because currentTurnHasExplicitIdentity=true.
    if (activeEntityIdBeforeTurn && !currentTurnHasExplicitIdentity && explicitCurrentEntityId && explicitCurrentEntityId !== activeEntityIdBeforeTurn) {
        delete nluResult.entities.entity_id;
        delete nluResult.entities.scheme_id;
        delete nluResult.entities.scheme_name;
        delete nluResult.entities.record_type;
        delete nluResult.entities.entityResolutionSource;
    }

    const effectiveExplicitCurrentEntityId = nluResult.entities?.entity_id ? String(nluResult.entities.entity_id) : null;
    const explicitEntitySwitch = Boolean(
        effectiveExplicitCurrentEntityId &&
        effectiveExplicitCurrentEntityId !== activeEntityIdBeforeTurn &&
        currentTurnHasExplicitIdentity
    );
    if (explicitEntitySwitch) {
        // A real entity switch starts a new calculation/recommendation branch
        // while preserving unrelated user profile information. Never carry a
        // previous scheme's amount/sector/category into a newly named scheme.
        context.context = {
            ...(context.context || {}),
            activeEntity: { type: nluResult.entities.record_type === 'Service' ? 'service' : 'scheme', id: explicitCurrentEntityId },
            recommendationCandidates: null,
            recommendationEntities: null,
            pendingClarification: null,
            calculationInputs: null
        };
        const switchedRecord = (context.allSchemes || [...context.schemes, ...context.services]).find(r => String(r.id || r.scheme_id) === explicitCurrentEntityId);
        context.activeScheme = switchedRecord && !(switchedRecord._isService || switchedRecord.record_type === 'Service') ? switchedRecord : null;
        updatedContext = { ...updatedContext, activeEntity: { type: nluResult.entities.record_type === 'Service' ? 'service' : 'scheme', id: explicitCurrentEntityId }, calculationInputs: null, recommendationCandidates: null, recommendationEntities: null, pendingClarification: null };
    }

    const activeCalculationId = context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id;
    const activeContextId = context.context?.activeEntity?.id || activeCalculationId;
    const activeContextPresent = Boolean(activeContextId);
    const activeRecordForFollowUpSignal = activeContextPresent
        ? allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(activeContextId))
        : null;
    const calculationInputFollowUpSignal = Boolean(
        activeRecordForFollowUpSignal &&
        hasActiveCalculationInputMention(question, activeRecordForFollowUpSignal)
    );
    const contextFollowUpSignal = activeContextPresent && !explicitEntitySwitch && (
        nluResult.entities?.amount != null ||
        nluResult.entities?.sector ||
        nluResult.entities?.user_category ||
        calculationInputFollowUpSignal ||
        /\b(?:documents?|papers?|proof|apply|application|process|portal|website|subsidy|loan|calculate|calculation|project|investment|cost|manufacturing|service|category|cast|age|eligib)\b|दस्तावेज|कागजात|आवेदन|प्रक्रिया|पोर्टल|सब्सिडी|लोन|गणना|परियोजना|विनिर्माण|सेवा|श्रेणी|उम्र|पात्र/i.test(String(question || ''))
    );
    if (nluResult.intent === 'UNKNOWN' || contextFollowUpSignal || /\b(?:isme|ismein|iske|iske liye|usme|uske|it|this|that|therein|mein|iska|is ka)\b|इसमें|इसमे|इसके|इसके लिए|उसमें|उसके|इसका/i.test(String(question || ''))) {
        followUpResult = await handleFollowUp(nluResult, lang, context);
        const followEntityId = followUpResult?.entities?.entity_id || followUpResult?.entities?.scheme_id;
        const activeIdForFollowup = activeEntityIdBeforeTurn;
        const globalHijack = Boolean(
            followUpResult && activeIdForFollowup && !explicitEntitySwitch && followEntityId &&
            String(followEntityId) !== String(activeIdForFollowup)
        );
        if (globalHijack) {
            // The helper found another record globally, but the user did not
            // explicitly name a new entity. Rebind immediately to the active
            // canonical JSON record instead of allowing later global retrieval
            // to hijack this turn.
            const activeRecordForFollowup = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(activeIdForFollowup));
            if (activeRecordForFollowup) {
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: activeIdForFollowup,
                    scheme_id: activeIdForFollowup,
                    scheme_name: activeRecordForFollowup.name,
                    record_type: activeRecordForFollowup.record_type === 'Service' || activeRecordForFollowup._isService ? 'service' : 'scheme',
                    contextInherited: true,
                    entityResolutionSource: 'context'
                };
                if (/\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाण/i.test(String(question || ''))) nluResult.intent = 'LIST_DOCUMENTS';
                else if (/\b(?:portal|website|url)\b|पोर्टल|वेबसाइट/i.test(String(question || ''))) nluResult.intent = 'ASK_PORTAL';
                else if (/\b(?:apply|application|process|procedure|kaise|kese|kesse|milega|apply)\b|आवेदन|प्रक्रिया|पंजीकरण/i.test(String(question || ''))) nluResult.intent = 'ASK_PROCESS';
                canonicalRecord = activeRecordForFollowup;
                context.activeScheme = activeRecordForFollowup.record_type === 'Service' || activeRecordForFollowup._isService ? null : activeRecordForFollowup;
            }
            followUpResult = null;
        } else if (followUpResult) {
            Object.assign(nluResult, followUpResult);
            if (followUpResult.updatedContext && typeof followUpResult.updatedContext === 'object') {
                updatedContext = { ...updatedContext, ...followUpResult.updatedContext };
            }

            // A context-resolved calculation-input follow-up is already bound
            // to the active canonical record. Broad lexical ambiguity produced
            // by generic words such as `urban`/`general` must not override that
            // stronger conversational binding later in the dispatch pipeline.
            // Keep this generic: the binding comes from the active record +
            // follow-up handler, never from a scheme-specific ID.
            if (followUpResult.intent === 'CALCULATE' && followUpResult.entities?.contextInherited && followEntityId) {
                delete nluResult.entities.ambiguous_candidates;
                delete nluResult.entities.ambiguous_candidate_records;
                delete nluResult.entities.candidates;
                delete nluResult.entities.scheme_candidates;
                nluResult.intent = 'CALCULATE';
                nluResult.plan = { ...(nluResult.plan || {}), intents: ['CALCULATE'], multiIntent: false };
            }
            if (followEntityId) {
                const followRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(followEntityId));
                if (followRecord) canonicalRecord = followRecord;
            }
        }

        // Context-preserving result contract: a follow-up resolved against the
        // active canonical entity must expose that same canonical record on the
        // returned result. This keeps conversational callers/tests from losing
        // the active scheme even when a field/calculation helper returns only
        // intent + reply metadata.
        if (followUpResult && !followUpResult.scheme && canonicalRecord) {
            followUpResult.scheme = canonicalRecord;
            nluResult.scheme = canonicalRecord;
        }
        if (!followUpResult && activeContextPresent && context.context?.activeEntity?.id) {
            // Final dynamic fallback: when the general follow-up helper cannot
            // classify a numeric/field continuation, bind the turn to the
            // already-active JSON record rather than allowing global retrieval to
            // choose an unrelated record. The target and calculation model are
            // entirely taken from the active JSON record.
            const activeId = String(context.context.activeEntity.id);
            const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
            const genericCalculationSignal = Boolean(
                nluResult.entities?.amount != null ||
                nluResult.entities?.project_cost != null ||
                /\b(?:project|investment|cost|amount|subsidy|loan|funding|contribution|calculate|calculation|kitna|kitni|paisa)\b|परियोजना|लागत|राशि|सब्सिडी|लोन|गणना|कितना|कितनी/i.test(String(question || ''))
            );
            const genericFieldSignal = /\b(?:documents?|papers?|proof|apply|application|process|portal|website|url|eligib|eligible|age|category)\b|दस्तावेज|कागजात|आवेदन|प्रक्रिया|पोर्टल|पात्र|उम्र|श्रेणी/i.test(String(question || ''));
            if (activeRecord && (genericCalculationSignal || genericFieldSignal)) {
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: activeId,
                    scheme_id: activeId,
                    scheme_name: activeRecord.name,
                    record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme',
                    contextInherited: true,
                    entityResolutionSource: 'context'
                };
                if (genericCalculationSignal && activeRecord.calculation && !genericFieldSignal) nluResult.intent = 'CALCULATE';
                canonicalRecord = activeRecord;
                context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;
            }
        }
    }

    // Final context guard immediately before dispatch. At this point all generic
    // search/classification passes have run. If the user has not explicitly named
    // a new canonical entity, an active session entity remains authoritative for
    // calculations and field follow-ups. This prevents keyword-only matches such
    // as 'subsidy' from switching MUDRA -> PMEGP.
    if ((context.context?.activeEntity?.id || context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id) && !explicitEntitySwitch) {
        const activeId = String(context.context?.activeEntity?.id || context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        const turnIsGenericContinuation = Boolean(
            nluResult.entities?.amount != null ||
            nluResult.entities?.project_cost != null ||
            /(?:project\s*cost|project\s*amount|investment|budget|cost|subsidy|grant|assistance|loan|calculate|calculation|kitna|kitni|paisa|contribution)\b|प्रोजेक्ट|लागत|निवेश|बजट|सब्सिडी|अनुदान|सहायता|लोन|गणना|कितना|कितनी|पैसा|योगदान/i.test(String(question || ''))
        );
        if (activeRecord && turnIsGenericContinuation) {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeId,
                scheme_id: activeId,
                scheme_name: activeRecord.name,
                record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme',
                contextInherited: true,
                entityResolutionSource: 'final_active_context_guard'
            };
            if (nluResult.semantic?.intent === 'CALCULATE' || nluResult.entities?.amount != null || /project\s*cost|लागत|गणना|सब्सिडी|लोन|कितना|कितनी/i.test(String(question || ''))) {
                nluResult.intent = activeRecord.calculation ? 'CALCULATE' : 'INFO_GET';
            }
            context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;
        }
    }

    // ============================================================
    // 🔒 Final explicit-process precedence guard
    // ============================================================
    // A fully named canonical scheme/service followed by an explicit process
    // request must route to ProcessFlow even if an earlier generic INFO_GET
    // decision captured the same entity. Calculation/eligibility/documents/
    // portal requests retain their dedicated precedence.
    if (!nluResult.plan?.multiIntent && explicitSubjectRecord) {
        const qProcessFinal = String(question || '');
        const explicitProcessCue = /\b(?:process|procedure|application\s+process|how\s+to\s+apply|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kaha\s+hot(?:i|e)|kahan\s+hot(?:i|e)|training\s+(?:kaha|kahan|kaise))\b|आवेदन|प्रक्रिया|पंजीकरण|प्रशिक्षण/i.test(qProcessFinal);
        const explicitNonProcessCue = /\b(?:subsidy|grant|calculate|calculation|compute|kitna|kitni|amount|loan\s+amount|interest|portal|website|url|documents?|papers?|proof|eligible|eligibility|who\s+can)\b|सब्सिडी|अनुदान|गणना|कितना|कितनी|राशि|लोन|ब्याज|पोर्टल|दस्तावेज|पात्रता|कौन\s+पात्र/i.test(qProcessFinal);
        if (explicitProcessCue && !explicitNonProcessCue) {
            nluResult.intent = 'ASK_PROCESS';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['ASK_PROCESS'], multiIntent: false };
        }
    }

    // ============================================================
    // 🔥 STEP 4: Main Intent Routing
    // ============================================================
    const schemeAliases = (context.allSchemes || []).reduce((acc, scheme) => {
        const raw = scheme;
        const canonicalName = raw.name;
        const aliases = [
            raw.id,
            raw.name,
            raw.name_hi,
            ...(raw.keywords || []),
            ...(raw.colloquial_searches || [])
        ].filter(Boolean).map(a => String(a).toLowerCase());
        aliases.forEach(alias => acc[alias] = canonicalName);
        return acc;
    }, {});

    const hasComparisonIndicator = /\b(?:vs|v\/s|versus|compare|comparison|difference|better)\b|\bya\b|तुलना|अंतर|बनाम|के बीच|कौन बेहतर/i.test(String(question || ''));

    // Comparison targets are resolved by queryParser using canonical alias ownership; do not re-expand them here.

    // V8: A concrete calculation identity may outrank a generic concept token,
    // but only when the query contains a numeric/project input (or an explicit
    // calculation cue). Generic recommendation language such as
    // `training + loan + marketing support` must never be promoted to CALCULATE.
    if (!nluResult.plan?.multiIntent) {
        const qTextV8 = String(question || '');
        const hasNumericProjectInputV8 = /\b\d+(?:[.,]\d+)?\s*(?:lakh|lac|crore)\b/i.test(qTextV8);
        const hasExplicitCalcCueV8 = /\b(?:calculate|calculation|compute|subsidy|grant|margin\s+money|funding|contribution|share|hissa|kitna|kitni|loan\s+amount)\b|गणना|सब्सिडी|अनुदान|मार्जिन\s+मनी|फंडिंग|योगदान|हिस्सा|कितना|कितनी/i.test(qTextV8);
        if (hasNumericProjectInputV8 || hasExplicitCalcCueV8) {
            const qLower = qTextV8.toLowerCase().normalize('NFKC');
            const genericIdentityTokensV8 = new Set([
                'cfc','scheme','yojana','policy','programme','program','loan','funding','contribution','share','hissa',
                'subsidy','grant','amount','project','cost','investment','manufacturing','service','handloom','powerloom',
                'special','general','sc','st','obc','ews','category','infrastructure','cluster','support','benefit','benefits'
            ]);
            const concreteCalcCandidatesV8 = (context.allSchemes || []).filter(r =>
                r?.service_subtype !== 'concept_definition' && r?.calculation
            ).map(r => {
                const rawIds = [
                    r.id, r.name, r.name_hi, r.short_name,
                    ...(Array.isArray(r.keywords) ? r.keywords : []),
                    ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                    ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])
                ].filter(Boolean);
                const ids = rawIds.map(x => String(x).toLowerCase().normalize('NFKC')
                    .replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim())
                    .filter(id => id.length >= 4 && qLower.includes(id))
                    .filter(id => {
                        const toks = id.split(/\s+/).filter(Boolean);
                        return toks.length >= 2 || !genericIdentityTokensV8.has(id);
                    });
                const bestHit = ids.sort((a,b) => {
                    const sa = a.split(/\s+/).filter(Boolean).length > 1 ? 1 : 0;
                    const sb = b.split(/\s+/).filter(Boolean).length > 1 ? 1 : 0;
                    return sb - sa || b.length - a.length;
                })[0] || '';
                return bestHit ? { r, bestHit } : null;
            }).filter(Boolean);
            const topLen = concreteCalcCandidatesV8.length
                ? Math.max(...concreteCalcCandidatesV8.map(x => x.bestHit.length)) : 0;
            const top = concreteCalcCandidatesV8.filter(x => x.bestHit.length === topLen);
            const uniqueTop = [...new Map(top.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
            if (uniqueTop.length === 1) {
                const r = uniqueTop[0];
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: r.id || r.scheme_id,
                    scheme_id: r.id || r.scheme_id,
                    scheme_name: r.name,
                    record_type: r.record_type || 'Scheme',
                    entityResolutionSource: 'concrete_calculation_identity'
                };
                nluResult.intent = 'CALCULATE';
            }
        }
    }

    // V8 concept-modifier rescue: when a dedicated concept record is already
    // resolved, answer benefit/purpose/meaning questions with the concept handler
    // before any generic service-detail renderer can take over. Concrete schemes
    // (e.g. `ODOP Margin Money Scheme kya hai`) remain protected by their explicit
    // non-concept identity.
    const conceptCue = /(?:what\s+is|what\s+are|full\s+form|expansion|kya\s+hai|kya\s+he|kya\s+h|\bkya\b|\bkya\s+hota\s+hai\b|\bkya\s+hota\b|\bkya\s+milega\b|ka\s+arth|meaning|definition|purpose|objective|benefit|benefits|advantage|advantages|अर्थ|मतलब|क्या\s+है|उद्देश्य|लाभ|फायदा|फायदे)/i;
    if (isDefinitionTurn && !nluResult.entities?.definition_registry_lock) {
        const conceptIdentityHits = (context.allSchemes || []).filter(r => r?.service_subtype === 'concept_definition').flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.synonyms) ? r.synonyms : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const hit = vals.filter(v => {
                const tokens = v.split(/\s+/).filter(Boolean);
                return v.length >= 3 && ((tokens.length >= 2 && normalizedQ.includes(v)) || (tokens.length === 1 && v.length >= 4 && normalizedQ.includes(v)));
            }).sort((a,b)=>b.length-a.length)[0];
            return hit ? [{r,hit}] : [];
        });
        const uniqConcept = [...new Map(conceptIdentityHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqConcept.length === 1 && !hasExplicitCanonicalCategoryIdentity) {
            const r = uniqConcept[0];
            const currentEntity = nluResult.entities?.entity_id ? (context.allSchemes || []).find(x => String(x.id || x.scheme_id) === String(nluResult.entities.entity_id)) : null;
            const currentIsWeakNonConcept = !currentEntity || currentEntity.service_subtype !== 'concept_definition';
            if (currentIsWeakNonConcept) {
                nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || 'Service', entityResolutionSource: 'concept_definition_registry' };
                nluResult.intent = 'DEFINE_CONCEPT';
                nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
            }
        }
    }


    // Last pre-concept identity bind. If the current definition question contains
    // one unique multi-word canonical identity from the JSON registry, bind it now
    // so the generic concept fast-path below cannot intercept it.
    if (isDefinitionTurn && !nluResult.plan?.multiIntent) {
        const definitionQ = normalizedQ;
        const hits = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition').flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const match = vals.filter(v => v.split(/\s+/).length >= 2 && v.length >= 4 && definitionQ.includes(v)).sort((a,b)=>b.length-a.length)[0];
            return match ? [{ r, match }] : [];
        });
        const uniq = [...new Map(hits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniq.length === 1) {
            const r = uniq[0];
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'definition_preconcept' };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }
    // Dedicated concept records are resolved before generic service-detail routing.
    // This stays fully data-driven: only records explicitly marked
    // service_subtype=concept_definition are eligible for this fast path.
    if (isDefinitionTurn) {
        const definitionQ = normalizedQ;

        // Explicit non-concept multi-word identity wins first (e.g. ODOP CFC).
        const nonConceptHits = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition').flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const hit = vals.filter(v => v.length >= 4 && v.split(/\s+/).length >= 2 && definitionQ.includes(v)).sort((a,b)=>b.length-a.length)[0];
            return hit ? [{r,hit}] : [];
        });
        const uniqNonConcept = [...new Map(nonConceptHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqNonConcept.length === 1) {
            const r = uniqNonConcept[0];
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'definition_preconcept' };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        } else {
            // Otherwise, when the JSON corpus contains one explicit concept-definition
            // owner for the phrase, bind to that concept rather than to a similarly
            // named form/service record.
            const conceptHits = (context.allSchemes || []).filter(r => r?.service_subtype === 'concept_definition').flatMap(r => {
                const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.synonyms) ? r.synonyms : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : [])]
                    .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
                const hit = vals.filter(v => v.length >= 3 && definitionQ.includes(v)).sort((a,b)=>b.length-a.length)[0];
                return hit ? [{r,hit}] : [];
            });
            const uniqConcept = [...new Map(conceptHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
            if (uniqConcept.length === 1) {
                const r = uniqConcept[0];
                nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: 'Service', entityResolutionSource: 'concept_preconcept' };
                nluResult.intent = 'DEFINE_CONCEPT';
                nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
            }
        }
    }

    if (isDefinitionTurn) {
        const definitionQ = normalizedQ;
        const schemeIdentityHits = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition' && !(r._isService || r.record_type === 'Service')).flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const hit = vals.filter(v => v.length >= 4 && v.split(/\s+/).length >= 2 && definitionQ.includes(v)).sort((a,b)=>b.length-a.length)[0];
            return hit ? [{r,hit}] : [];
        });
        const longestSchemeIdentityLength = schemeIdentityHits.length ? Math.max(...schemeIdentityHits.map(x => x.hit.length)) : 0;
        const uniqueSchemeIdentity = [...new Map(schemeIdentityHits.filter(x => x.hit.length === longestSchemeIdentityLength).map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqueSchemeIdentity.length === 1 && longestSchemeIdentityLength >= 4) {
            const r = uniqueSchemeIdentity[0];
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || 'Scheme', entityResolutionSource: 'definition_scheme_final' };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        } else {
            const conceptIdentityHits = (context.allSchemes || []).filter(r => r?.service_subtype === 'concept_definition').flatMap(r => {
                const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.synonyms) ? r.synonyms : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : [])]
                    .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
                const hit = vals.filter(v => v.length >= 3 && definitionQ.includes(v)).sort((a,b)=>b.length-a.length)[0];
                return hit ? [{r,hit}] : [];
            });
            const uniqueConceptIdentity = [...new Map(conceptIdentityHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
            if (uniqueConceptIdentity.length === 1) {
                const r = uniqueConceptIdentity[0];
                const result = await handleConceptDefinition(question, null, lang);
                if (result) {
                    result.scheme = r;
                    result.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: r.id || r.scheme_id }, activeEntities: null };
                    return result;
                }
            }
        }
    }

    const hasExplicitDefinitionIdentity = isDefinitionTurn && (() => {
        const q = normalizedQ;
        const stripped = q
            .replace(/(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)/gi, ' ')
            .replace(/क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/gi, ' ')
            .replace(/[?ØŸ.!,:;()\[\]{}]/g, ' ')
            .replace(/(?:please|please\s+tell|scheme|yojana|policy|program|programme)/gi, ' ')
            .replace(/(?:कृपया|योजना|नीति|स्कीम)/gi, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        return (context.allSchemes || []).some(r => {
            const values = [r.id, r.name, r.name_hi, r.short_name,
                ...(Array.isArray(r.keywords) ? r.keywords : []),
                ...(Array.isArray(r.synonyms) ? r.synonyms : []),
                ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []),
                ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : []),
                ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])
            ].filter(Boolean);
            return values.some(v => {
                const a = String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
                if (!a || a.length < 3) return false;
                const tokens = a.split(/\s+/).filter(Boolean);
                if (!q.includes(a)) return false;
                if (tokens.length >= 2) return stripped.includes(a) && stripped.replace(a, '').trim() === '';
                return stripped === a;
            });
        });
    })();
    if (isDefinitionTurn && !context.context?.activeEntity?.id && !hasExplicitDefinitionIdentity && !nluResult.plan?.multiIntent) {
        return {
            reply: lang === 'hi'
                ? 'मेरे उपलब्ध schemes.json और services.json डेटा में इस प्रश्न का सत्यापित उत्तर उपलब्ध नहीं है।'
                : 'A verified answer to this question is not available in my current schemes.json and services.json data.',
            mode: 'data_unavailable',
            score: 100,
            updatedContext: {}
        };
    }

    const earlyConceptRecord = isDefinitionTurn ? searchRecord(question, allRecordsForResolution) : null;
    if (isDefinitionTurn && !nluResult.plan?.multiIntent && !nluResult.entities?.entity_id && earlyConceptRecord?.service_subtype === 'concept_definition') {
        const conceptResult = await handleConceptDefinition(question, null, lang);
        if (conceptResult) {
            conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: earlyConceptRecord.id } };
            return conceptResult;
        }
    }
    const relativeCue = /\b(?:isme|ismein|iske|iske liye|usme|uske|it|this|that|therein|mein|iska|is ka)\b|इसमें|इसमे|इसके|इसके लिए|उसमें|उसके|इसका/i;
    const hasAmount = nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
    const hasStrongExplicitEntity = !!(nluResult.entities?.entity_id || nluResult.entities?.scheme_name);
    const hasRelativeFollowUp = relativeCue.test(String(question || ''));
    const hasDirectCalculationCue = /(?:calculate|calculation|compute|how much|subsidy|loan amount|funding|contribution|kitna|kitni|गणना|सब्सिडी|कितना|कितनी|राशि)/i.test(String(question || ''));
    const hasProjectAmountCue = hasAmount && hasStrongExplicitEntity && nluResult.intent !== 'RECOMMEND_SCHEME' && /\b(?:project|investment|cost)\b/i.test(String(question || ''));
    const hasDirectCalculation = hasDirectCalculationCue || hasProjectAmountCue || (hasAmount && hasRelativeFollowUp);
    const hasEligibilityQuestionCue = /(?:eligible|eligibility|qualify|who can|age limit|minimum age|max(?:imum)? age|kitni\s+umr|kitni\s+umar|umr|umar|age|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु)/i.test(String(question || ''));
    const hasMeaningfulCalculationCue = /(?:calculate|calculation|compute|subsidy|grant|loan amount|funding|contribution|project cost|investment|eligibility calculation|गणना|सब्सिडी|अनुदान|ऋण\s*राशि|फंडिंग|योगदान|परियोजना\s*लागत|निवेश)/i.test(String(question || ''));

    if (!nluResult.entities?.ambiguous_candidates?.length && hasStrongExplicitEntity) {
        const processCue = /\b(?:portal|official portal|apply|application|process|procedure|how to|kaise|kaha|kahan)\b|पोर्टल|आवेदन|प्रक्रिया|कैसे|कहाँ/i.test(String(question || ''));
        if (!nluResult.plan?.multiIntent) {
            if (hasEligibilityQuestionCue && !hasMeaningfulCalculationCue) {
                nluResult.intent = 'CHECK_ELIGIBILITY';
            } else if (hasDirectCalculation && !hasEligibilityQuestionCue) {
                nluResult.intent = 'CALCULATE';
            } else if (processCue && !hasEligibilityQuestionCue) {
                nluResult.intent = 'ASK_PROCESS';
            }
        }
    }

    if (
        conceptCue.test(String(question || '')) &&
        !hasDirectCalculation &&
        !hasRelativeFollowUp &&
        !nluResult.plan?.multiIntent
    ) {

        const exactConceptIdentityHit = (context.allSchemes || []).filter(r => r?.service_subtype === 'concept_definition').find(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(r.keywords || []), ...(r.synonyms || []), ...(r.colloquial_searches || []), ...(r.hinglish_queries || [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const qLower = String(question || '').toLowerCase().normalize('NFKC');
            return vals.some(v => v.length >= 4 && qLower.includes(v));
        });
        const weakResolvedEntity = nluResult.entities?.entity_id ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id)) : null;
        const concreteIdentityMentionedHere = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition').some(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(r.aliases || []), ...(r.synonyms || [])]
                .filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim());
            return vals.some(v => {
                const stripped = v.replace(/(?:\s+\b(?:scheme|yojana|policy|programme|program|service)\b)+$/i, '').trim();
                return stripped.length >= 4 && normalizedQ.includes(stripped);
            });
        });
        const conceptModifierOnly = /(?:benefit|benefits|advantage|advantages|purpose|objective|meaning|definition|what\s+is|what\s+are|kya\s+hai|kya\s+he|kya\s+hota|ka\s+matlab|लाभ|फायदा|उद्देश्य|मतलब)/i.test(String(question || ''));
        if (exactConceptIdentityHit && conceptModifierOnly && !concreteIdentityMentionedHere && (!weakResolvedEntity || weakResolvedEntity.service_subtype !== 'concept_definition')) {
            const conceptResult = await handleConceptDefinition(question, null, lang);
            if (conceptResult) {
                conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: exactConceptIdentityHit.id || exactConceptIdentityHit.scheme_id } };
                return conceptResult;
            }
        }
        const explicitEntityAlreadyResolved = Boolean(nluResult.entities?.entity_id || nluResult.entities?.scheme_name);
        if (nluResult.plan?.multiIntent) {
            // Multi-intent turns must bypass concept lookup entirely; a generic
            // phrase such as 'margin money' or 'kya' must not hijack the plan.
        } else {
            const conceptResult = await handleConceptDefinition(question, null, lang);
            if (conceptResult && !explicitEntityAlreadyResolved && !hasStrongExplicitEntity) {
                console.log(`[MainHandler] Concept routing applied for: "${question}"`);
                return { ...conceptResult, updatedContext };
            }
        }
    }

    if (nluResult.intent === 'CHECK_ELIGIBILITY' && nluResult.entities?.entity_id && nluResult.plan && !nluResult.plan.multiIntent) {
        nluResult.plan = { ...nluResult.plan, intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
    }

    // Final definition intent guard: an explicit concrete scheme/service asking
    // what it is must stay informational (unless a genuine amount-based cue is
    // present). This prevents names containing finance terms such as `margin
    // money` from being mistaken for a calculation request.
    if (isDefinitionTurn && nluResult.entities?.entity_id && !nluResult.plan?.multiIntent) {
        const definitionTarget = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        const genuineAmountCue = /\b(?:calculate|calculation|compute|project\s+cost|investment|loan\s+amount|funding|contribution|share)\b|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान|हिस्सा/i.test(String(question || '')) || nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
        if (definitionTarget && definitionTarget.service_subtype !== 'concept_definition' && !genuineAmountCue) {
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Concept-definition records are dedicated entries in services.json.
    // Answer them with the concept formatter before generic field/detail routing
    // can render the same record as a full service card.
    if (isDefinitionTurn && !nluResult.plan?.multiIntent && conceptDefinitionRecord && !nluResult.entities?.entity_id && !/\b(?:scheme|yojana|policy|programme|program)\b/i.test(String(question || ''))) {
        const conceptResult = await handleConceptDefinition(question, null, lang);
        if (conceptResult) {
            conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: conceptDefinitionRecord.id } };
            return conceptResult;
        }
    }
    if (nluResult.intent === 'CALCULATE' && nluResult.entities?.entity_id && nluResult.plan && !nluResult.plan.multiIntent && nluResult.entities?.amount == null && !/\b(?:documents?|papers?|process|procedure|portal|apply|application|eligible|eligibility|compare|difference|vs|versus)\b/i.test(String(question || ''))) {
        nluResult.plan = { ...nluResult.plan, intents: ['CALCULATE'], multiIntent: false };
    }

    // Last entity hijack guard before field/detail responses. If the question
    // is generic financing+subsidy language and does not name a canonical
    // record from the JSON datasets, never let a search hit force calculation
    // of an unrelated record.
    if (hasFinancingAndSubsidyCue) {
        const explicitlyNamedRecord = allRecordsForResolution.some(r => {
            const vals = [r.id, r.short_name, r.name, r.name_hi].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim());
            return vals.some(v => v.length >= 4 && normalizedQ.includes(v));
        });
        if (!explicitlyNamedRecord) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), financingAndSubsidy: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }

    // if (nluResult.entities?.entity_id && !nluResult.entities?.ambiguous_candidates?.length && !nluResult.plan?.multiIntent && nluResult.intent !== 'CHECK_ELIGIBILITY' && nluResult.intent !== 'COMPARE_SCHEMES' && nluResult.intent !== 'DEFINE_CONCEPT') {
    //     const raw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
    //     if (raw) {
    //         const qEarly = String(question || '');
    //         const portalOnlyCue = /\b(?:official\s+portal|portal|website|url|official\s+site|official\s+link)\b|पोर्टल|वेबसाइट|यूआरएल|लिंक/i.test(qEarly) && !/\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply)\b|आवेदन|प्रक्रिया|कैसे\s+आवेदन|कैसे\s+अप्लाई/i.test(qEarly);
    //         const processIntentCue = /\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kesega|kessega|kaisega|loan\s+kaise|loan\s+kese)\b|आवेदन|प्रक्रिया|कैसे|कहाँ/i.test(qEarly) && !portalOnlyCue;
    //         const definitionIntentCue = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(qEarly);
    //         if (raw.service_subtype === 'concept_definition' && definitionIntentCue) {
    //             nluResult.intent = 'DEFINE_CONCEPT';
    //         } else if (portalOnlyCue) {
    //             nluResult.intent = 'ASK_PORTAL';
    //         } else if (processIntentCue && !/\b(?:subsidy|calculate|calculation|kitna|kitni|amount|grant)\b|सब्सिडी|गणना|कितना|कितनी|राशि/i.test(qEarly)) {
    //             nluResult.intent = 'ASK_PROCESS';
    //         }
    //         if (nluResult.intent === 'DEFINE_CONCEPT') {
    //             const conceptResult = await handleConceptDefinition(qEarly, null, lang);
    //             if (conceptResult) {
    //                 conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: raw.id || raw.scheme_id }, activeEntities: null };
    //                 return conceptResult;
    //             }
    //         }
    //         if (nluResult.intent === 'ASK_PROCESS') {
    //             const process = raw.application_process || raw.process || raw.process_steps || raw.application_steps || [raw.process_tier_1, raw.process_tier_2, raw.process_tier_3].filter(Boolean);
    //             if (process) {
    //                 const steps = (Array.isArray(process) ? process : [process]).map(x => String(x || '').replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean);
    //                 const body = steps.map((x,i)=>`${i+1}. ${x}`).join('\n');
    //                 return { reply: lang === 'hi' ? `**${raw.name_hi || raw.name}** की प्रक्रिया:\n\n${body}` : `Process for **${raw.name}**:\n\n${body}`, mode: 'process', component: 'ProcessFlow', data: { title: raw.name_hi || raw.name, steps, portal: raw.official_portal || raw.application_portal || raw.go_link || null, processType: 'scheme_specific' }, score: 95, scheme: raw, updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null } };
    //             }
    //         }
    //         const requested = buildRequestedFieldResponse(raw, question, lang);
    //         const hasAmountVal = nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
    //         const calculationCue = /\b(?:calculate|calculation|compute|subsidy|grant|funding|contribution|amount|kitna|kitni|paisa|assistance)\b|गणना|सब्सिडी|अनुदान|राशि|कितना|कितनी|पैसा/i.test(String(question || ''));
    //         if (requested && (!hasAmountVal || !calculationCue || /\b(?:portal|website|url|documents?|papers?|proof)\b|पोर्टल|वेबसाइट|दस्तावेज|कागजात/i.test(String(question || '')))) {
    //             requested.updatedContext = { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
    //             return requested;
    //         }
    //     }
    // }


        // FINAL CURRENT-TURN FIELD DISPATCH: explicit documents/process requests
        // must win over generic detail rendering and weak legacy fast paths.
        // End-to-end advisor bundle must remain a recommendation flow even if a
        // downstream resolver temporarily attached a topic-level record (for
        // example `Textile`) from a broad lexical match. Only an explicitly named
        // canonical scheme is allowed to retain entity_id.
        if (nluResult.entities?.advisor_bundle) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
        }

        // This is intentionally placed immediately before the legacy field/detail
        // block so VSSY/MUDRA-style compact field queries cannot be collapsed into
        // a generic scheme card. Multi-intent turns continue to the planner.
        if (nluResult.entities?.entity_id && !nluResult.plan?.multiIntent) {
            const currentRaw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
            const currentQ = String(question || '');
            const docsCue = /\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(currentQ);
            const processCueDirect = /\b(?:process|procedure|application\s+process|how\s+to\s+apply|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply)\b|आवेदन|प्रक्रिया|पंजीकरण/i.test(currentQ);
            if (currentRaw && docsCue) {
                const docs = currentRaw.required_documents || currentRaw.documents_required || currentRaw.documents;
                if (docs && (!(Array.isArray(docs)) || docs.length)) {
                    const list = Array.isArray(docs) ? docs.map(x => `• ${x}`).join('\n') : `• ${docs}`;
                    return {
                        reply: lang === 'hi' ? `**${currentRaw.name_hi || currentRaw.name}** के लिए आवश्यक दस्तावेज़:\n\n${list}` : `Required documents for **${currentRaw.name}**:\n\n${list}`,
                        mode: 'documents', score: 99, scheme: currentRaw,
                        updatedContext: { ...updatedContext, activeEntity: { type: currentRaw.record_type === 'Service' || currentRaw._isService ? 'service' : 'scheme', id: currentRaw.id || currentRaw.scheme_id }, activeEntities: null }
                    };
                }
            }
            if (currentRaw && processCueDirect) {
                return buildProcessFlowResponse(currentRaw, lang, updatedContext);
            }
        }

        if (nluResult.entities?.entity_id && !nluResult.entities?.ambiguous_candidates?.length && !nluResult.plan?.multiIntent && nluResult.intent !== 'CHECK_ELIGIBILITY' && nluResult.intent !== 'COMPARE_SCHEMES' && nluResult.intent !== 'DEFINE_CONCEPT') {
        const raw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        if (raw) {
            const qEarly = String(question || '');
            const portalOnlyCue = /\b(?:official\s+portal|portal|website|url|official\s+site|official\s+link)\b|पोर्टल|वेबसाइट|यूआरएल|लिंक/i.test(qEarly) && !/\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply)\b|आवेदन|प्रक्रिया|कैसे\s+आवेदन|कैसे\s+अप्लाई/i.test(qEarly);
            const processIntentCue = /\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kesega|kessega|kaisega|loan\s+kaise|loan\s+kese)\b|आवेदन|प्रक्रिया|कैसे|कहाँ/i.test(qEarly) && !portalOnlyCue;
            const definitionIntentCue = /\b(?:what\s+is|what\s+are|full\s+form|expansion|meaning|define|definition|kya\s+hai|kya\s+he|kya\s+hota|ka\s+(?:kya\s+)?matlab)\b|क्या\s+है|पूरा\s+नाम|पूर्ण\s+रूप|मतलब|अर्थ/i.test(qEarly);
            if (raw.service_subtype === 'concept_definition' && definitionIntentCue) {
                nluResult.intent = 'DEFINE_CONCEPT';
            } else if (portalOnlyCue) {
                nluResult.intent = 'ASK_PORTAL';
            } else if (processIntentCue && !/\b(?:subsidy|calculate|calculation|kitna|kitni|amount|grant)\b|सब्सिडी|गणना|कितना|कितनी|राशि/i.test(qEarly)) {
                nluResult.intent = 'ASK_PROCESS';
            }
            if (nluResult.intent === 'DEFINE_CONCEPT') {
                const conceptResult = await handleConceptDefinition(qEarly, null, lang);
                if (conceptResult) {
                    conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: raw.id || raw.scheme_id }, activeEntities: null };
                    return conceptResult;
                }
            }
            if (nluResult.intent === 'ASK_PROCESS' && !nluResult.plan?.multiIntent && !protectedMultiIntentPlan) {
                return buildProcessFlowResponse(raw, lang, updatedContext);
            }
            // A multi-intent plan must reach the combined execution layer so that
            // process/portal/document information does not swallow calculations or eligibility.
            if (nluResult.intent === 'ASK_PORTAL' && !nluResult.plan?.multiIntent && !protectedMultiIntentPlan) {
                // Portal-only requests must remain strictly scoped to the requested field.
                // Reuse the canonical portal builder rather than expanding into a full scheme card.
                const portal = buildPortalResponse(raw, lang);
                portal.scheme = raw;
                portal.updatedContext = {
                    ...updatedContext,
                    activeEntity: {
                        type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme',
                        id: raw.id || raw.scheme_id
                    },
                    activeEntities: null
                };
                return portal;
            }

            // Field-request fast path must respect explicit current-turn field intent.
            // Do this before the generic requested-field renderer, otherwise a query
            // such as `MUDRA ke documents` or `VSSY process` can be collapsed into a
            // full scheme-card response and never reach LIST_DOCUMENTS / ASK_PROCESS.
            const qField = String(question || '');
            const explicitDocsCue = /\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(qField);
            const explicitProcessCue = /\b(?:process|procedure|application\s+process|how\s+to\s+apply|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kaha\s+hot(?:i|e)|kahan\s+hot(?:i|e)|training\s+(?:kaha|kahan|kaise))\b|आवेदन|प्रक्रिया|पंजीकरण|प्रशिक्षण/i.test(qField);
            if (!nluResult.plan?.multiIntent && (explicitDocsCue || explicitProcessCue)) {
                if (explicitDocsCue) {
                    nluResult.intent = 'LIST_DOCUMENTS';
                    const docs = raw.required_documents || raw.documents_required || raw.documents;
                    if (docs && (!(Array.isArray(docs)) || docs.length)) {
                        const list = Array.isArray(docs) ? docs.map(x => `• ${x}`).join('\n') : `• ${docs}`;
                        return {
                            reply: lang === 'hi' ? `**${raw.name_hi || raw.name}** के लिए आवश्यक दस्तावेज़:\n\n${list}` : `Required documents for **${raw.name}**:\n\n${list}`,
                            mode: 'documents', score: 95, scheme: raw,
                            updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id } }
                        };
                    }
                }
                if (explicitProcessCue) {
                    nluResult.intent = 'ASK_PROCESS';
                    return buildProcessFlowResponse(raw, lang, updatedContext);
                }
            }

            const requested = buildRequestedFieldResponse(raw, question, lang);
            const hasAmountVal = nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
            const calculationCue = /\b(?:calculate|calculation|compute|subsidy|grant|funding|contribution|amount|kitna|kitni|paisa|assistance|share|hissa|state\s+share|spv|goi|gross|incentive|margin\s+money)\b|गणना|सब्सिडी|अनुदान|राशि|कितना|कितनी|पैसा|हिस्सा|राज्य|एसपीवी|प्रोत्साहन|मार्जिन/i.test(String(question || ''));
            if (requested && !nluResult.plan?.multiIntent && (!hasAmountVal || !calculationCue || /\b(?:portal|website|url|documents?|papers?|proof)\b|पोर्टल|वेबसाइट|दस्तावेज|कागजात/i.test(String(question || '')))) {
                if (/\bformula\b|सूत्र/i.test(String(question || '')) && /(?:mat|not|don't|do not|नहीं|मत)/i.test(String(question || ''))) {
                    requested.reply += lang === 'hi'
                        ? `\n\nℹ️ इस प्रश्न में दूसरी योजना का formula **${raw.name_hi || raw.name}** पर लागू नहीं किया गया है; उत्तर केवल इसी योजना के नियमों/डेटा पर आधारित है।`
                        : `\n\nℹ️ Another scheme's formula is not being applied to **${raw.name || raw.name_hi}**; this answer uses only this scheme's rules/data.`;
                }
                requested.updatedContext = { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
                return requested;
            }
        }
    }
    
    if (protectedMultiIntentPlan && !nluResult.entities?.compare_entities) {
        nluResult.plan = protectedMultiIntentPlan;
    }

    if (nluResult.plan?.multiIntent && nluResult.intent !== 'AMBIGUOUS_SCHEME_MATCH' && !nluResult.entities?.compare_entities) {
        const resolvedId = nluResult.entities?.entity_id || context.context?.activeEntity?.id;
        const raw = resolvedId
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(resolvedId))
            : null;
        if (raw) {
            const parts = [];
            const plan = nluResult.plan.intents || [];
            for (const plannedIntent of plan) {
                if (plannedIntent === 'INFO_GET') {
                    const info = raw._isService || raw.record_type === 'Service'
                        ? buildDetailedServiceResponse(raw, lang)
                        : buildDetailedSchemeResponse(raw, lang);
                    parts.push(info.reply);
                } else if (plannedIntent === 'CALCULATE') {
                    const calc = await handleCalculation(nluResult, lang, { ...context, activeScheme: context.activeScheme || (raw._isService ? null : raw) });
                    if (calc?.reply && !/couldn['’]?t find a calculable scheme|no calculation|calculable scheme/i.test(String(calc.reply))) {
                        parts.push(calc.reply);
                    } else {
                        const fieldFallback = buildRequestedFieldResponse(raw, question, lang);
                        if (fieldFallback?.reply) parts.push(fieldFallback.reply);
                    }
                } else if (plannedIntent === 'ASK_INTEREST') {
                    const interest = buildRequestedFieldResponse(raw, 'interest rate', lang);
                    if (interest?.reply) parts.push(interest.reply);
                    else parts.push(lang === 'hi' ? `**${raw.name_hi || raw.name}** के लिए ब्याज दर की जानकारी वर्तमान JSON डेटा में उपलब्ध नहीं है।` : `Interest-rate information for **${raw.name}** is not available in the current JSON data.`);
                } else if (plannedIntent === 'CHECK_ELIGIBILITY') {
                    const elig = await checkEligibility(nluResult, raw._raw || raw, lang);
                    if (elig?.reply) parts.push(elig.reply);
                } else if (plannedIntent === 'LIST_DOCUMENTS') {
                    const docs = raw.required_documents || raw.documents_required || raw.documents;
                    if (docs) {
                        const list = Array.isArray(docs) ? docs.map(x => `• ${x}`).join('\n') : `• ${docs}`;
                        parts.push(lang === 'hi' ? `**${raw.name_hi || raw.name}** के लिए आवश्यक दस्तावेज़:\n\n${list}` : `Required documents for **${raw.name}**:\n\n${list}`);
                    } else {
                        parts.push(lang === 'hi' ? 'इस रिकॉर्ड में आवश्यक दस्तावेज़ उपलब्ध नहीं हैं।' : 'Required document information is not available in the current data.');
                    }
                } else if (plannedIntent === 'ASK_PORTAL') {
                    const portal = buildRequestedFieldResponse(raw, 'official portal', lang);
                    if (portal?.reply) parts.push(portal.reply);
                } else if (plannedIntent === 'ASK_PROCESS') {
                    const portalFollowUpCue = /\b(?:official\s+portal|portal|website|url)\b|\b(?:official\s+site)\b|पोर्टल|वेबसाइट/i.test(String(question || ''));
                    if (portalFollowUpCue) {
                        const portal = buildRequestedFieldResponse(raw, 'official portal', lang);
                        if (portal?.reply) parts.push(portal.reply);
                    }

                    const processFlow = buildProcessFlowResponse(raw, lang, updatedContext);
                    if (processFlow?.reply) parts.push(processFlow.reply);
                }
            }
            if (parts.length >= 2) {
                return {
                    reply: parts.join('\n\n---\n\n'),
                    mode: 'multi_intent',
                    intents: plan,
                    querySlots: nluResult.plan.slots,
                    scheme: raw,
                    score: 100,
                    updatedContext: { ...updatedContext, activeEntity: { type: raw._isService || raw.record_type === 'Service' ? 'service' : 'scheme', id: raw.id || raw.scheme_id } }
                };
            }
        }
    }

    // Data-native understanding fallback: if the deterministic parser did not
    // attach an entity but the understanding layer resolved a concrete scheme or
    // service ID from the live JSON registry, adopt that ID. This is especially
    // useful for compact natural-language forms such as `CM YUVA 5 lakh margin
    // money`, without hardcoding any scheme name.

// F9 FAIL-CLOSED: questionUnderstanding's specificSchemeId/specificServiceId
// is advisory only. It must NOT create an entity when deterministic parsing
// has already established that the question contains no explicit entity.
// Financial understanding is handled by the guarded block above.
const understoodSpecificId = nluResult.entities?.entity_id || null;

if (!nluResult.entities?.entity_id && understoodSpecificId) {
    const understoodRecord = (context.allSchemes || []).find(
        r => String(r.id || r.scheme_id) === String(understoodSpecificId)
    );

    if (understoodRecord) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: understoodRecord.id || understoodRecord.scheme_id,
            scheme_id: understoodRecord.id || understoodRecord.scheme_id,
            scheme_name: understoodRecord.name,
            record_type: understoodRecord.record_type || (understoodRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'deterministic_registry'
        };
    }
}


    // Final high-confidence field routing before the main switch.
    if (nluResult.entities?.entity_id && !nluResult.entities?.ambiguous_candidates?.length && !nluResult.plan?.multiIntent && !protectedMultiIntentPlan) {
        const qText = String(question || '');
        if (/\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(qText)) {
            nluResult.intent = 'LIST_DOCUMENTS';
        } else if (/\b(?:official\s+portal|portal|website|url)\b|पोर्टल|वेबसाइट/i.test(qText)) {
            nluResult.intent = 'ASK_PORTAL';
        } else if (/\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein)\b|आवेदन|प्रक्रिया|पंजीकरण/i.test(qText) && !/\b(?:subsidy|calculate|calculation|kitna|kitni)\b|सब्सिडी|गणना/i.test(qText)) {
            nluResult.intent = 'ASK_PROCESS';
        }
    }

    // Final priority guard before dispatch: a generic loan+subsidy request
    // must enter recommendation, even if an earlier heuristic temporarily
    // classified it as calculation or attached a weak generic entity.
    if (hasFinancingAndSubsidyCue) {
        const currentId = nluResult.entities?.entity_id;
        const currentRecord = currentId ? allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(currentId)) : null;
        const identityValues = currentRecord ? [currentRecord.id, currentRecord.short_name, currentRecord.name, currentRecord.name_hi].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').trim()) : [];
        const explicitlyNamed = identityValues.some(v => v.length >= 4 && normalizedQ.includes(v));
        if (!explicitlyNamed) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), financingAndSubsidy: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
        }
    }

    // Final dynamic conversation lock: if the user has not explicitly named a
    // different canonical record, keep the session's active JSON record as the
    // target. This is what prevents `20 lakh`, `manufacturing`, `SC category`,
    // `documents`, etc. from jumping to an unrelated scheme.
    if (context.context?.activeEntity?.id) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        if (activeRecord) {
            const identityGenericTokens = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','portal','website','url','application','apply','process','procedure','documents','document','papers','proof','registration','eligibility','eligible','subsidy','grant','assistance','project','investment','manufacturing','service','category','age','kaise','kese','kesse','kahan','kaha','what','how','which','this','that','isme','ismein','iske','iske','liye','me','mein','kya','hai','he','kitna','kitni','milega','chahiye','current','official']);
            const identityAppearsInQuestion = (value) => {
                const a = String(value || '').toLowerCase().normalize('NFKC').trim();
                if (!a || a.length < 4) return false;
                const tokens = a.split(/[^a-z0-9\u0900-\u097f]+/i).filter(Boolean);
                const distinctive = tokens.filter(t => t.length >= 4 && !identityGenericTokens.has(t));
                if (tokens.length >= 2 && distinctive.length >= 1 && normalizedQ.includes(a)) return true;
                return distinctive.some(t => normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).includes(t));
            };
            const identityFields = [activeRecord.id, activeRecord.short_name, activeRecord.name, activeRecord.name_hi,
                ...(Array.isArray(activeRecord.typo_variants) ? activeRecord.typo_variants : [])].filter(Boolean);
            const namedOther = allRecordsForResolution.some(r => {
                const rid = String(r.id || r.scheme_id);
                if (rid === activeId) return false;
                return [r.id, r.short_name, r.name, r.name_hi,
                    ...(Array.isArray(r.typo_variants) ? r.typo_variants : [])].filter(Boolean).some(identityAppearsInQuestion);
            });
            const activeNamed = identityFields.some(identityAppearsInQuestion);
            const resolvedDifferentEntity = nluResult.entities?.entity_id && String(nluResult.entities.entity_id) !== activeId
                && currentTurnHasExplicitIdentity;
            const isGenericContinuation = !namedOther && !resolvedDifferentEntity && !/^(?:which|what)\s+(?:scheme|service)/i.test(String(question || ''));
            if (activeNamed || resolvedDifferentEntity || isGenericContinuation) {
                nluResult.entities = { ...(nluResult.entities || {}), entity_id: activeId, scheme_name: activeRecord.name, record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme', contextInherited: !activeNamed };
                context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;

                // A pending calculation may be completed over multiple turns.
                // When the current turn supplies any input declared by the active
                // calculation schema (or an already-parsed category/location/sector),
                // keep the calculation branch instead of falling into generic
                // recommendation. The target remains the active canonical record.
                if (activeRecord.calculation && (
                    hasActiveCalculationInputMention(question, activeRecord) ||
                    nluResult.entities?.user_category ||
                    /\b(?:urban|rural|manufacturing|service)\b|शहरी|ग्रामीण|विनिर्माण|सेवा/i.test(String(question || ''))
                )) {
                    nluResult.intent = 'CALCULATE';
                    nluResult.plan = { ...(nluResult.plan || {}), intents: ['CALCULATE'], multiIntent: false };
                }
            }
        }
    }

    // Final entity normalization immediately before dispatch. A strong JSON
    // identity match from this turn (direct or fuzzy alias) must not be replaced
    // by an older session entity. This is generic and data-driven.
    const activeEntityIdForFinal = String(context.context?.activeEntity?.id || '');
    const isGenericContinuationTurn = Boolean(activeEntityIdForFinal) && !directIdentityRecord;
    const fuzzyHasExplicitTurnEvidence = (() => {
        if (!strongFuzzyAliasRecord || !activeEntityIdForFinal) return Boolean(strongFuzzyAliasRecord);
        const generic = new Set(['scheme','yojana','policy','loan','loans','credit','finance','funding','business','service','subsidy','grant','benefit','project','investment','manufacturing','registration','portal','process','procedure','application','apply','documents','document','papers','proof','official','website','url','kahan','kaha','kaise','kese','kesse','milega','milti','amount','cost','lakh','crore','hai','kya','kitna','kitni','general','special','urban','rural','location','area','category','क्षेत्र','स्थान','शहरी','ग्रामीण','सामान्य','विशेष','श्रेणी']);
        const qTokens = normalizedQ.split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 5 && !generic.has(t));
        const values = [strongFuzzyAliasRecord.id, strongFuzzyAliasRecord.short_name, strongFuzzyAliasRecord.name, strongFuzzyAliasRecord.name_hi,
            ...(Array.isArray(strongFuzzyAliasRecord.typo_variants) ? strongFuzzyAliasRecord.typo_variants : []),
            ...(Array.isArray(strongFuzzyAliasRecord.synonyms) ? strongFuzzyAliasRecord.synonyms : []),
            ...(Array.isArray(strongFuzzyAliasRecord.keywords) ? strongFuzzyAliasRecord.keywords : [])].filter(Boolean);
        const identityTokens = values.flatMap(v => String(v).toLowerCase().normalize('NFKC').split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 5 && !generic.has(t)));
        const distance = (a,b) => { const dp = Array.from({length:b.length+1},(_,i)=>i); for(let i=1;i<=a.length;i++){let prev=dp[0];dp[0]=i;for(let j=1;j<=b.length;j++){const old=dp[j];dp[j]=Math.min(dp[j]+1,dp[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=old;}} return dp[b.length]; };
        return qTokens.some(qt => identityTokens.some(it => distance(qt,it)/Math.max(qt.length,it.length) <= 0.25));
    })();
    // A weak fuzzy match must never steal a live conversation from its active
    // JSON record. It can switch context only when the current turn itself has
    // a distinctive fuzzy identity signal (e.g. a typo of the record name).
    const recommendationRefinedRecord = nluResult.entities?.entityResolutionSource === 'recommendation_refinement' && nluResult.entities?.entity_id
        ? allRecordsForResolution.find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const directRecordIsActuallyNamed = Boolean(directIdentityRecord && identityAppears(directIdentityRecord));
    const parsedRecordIsActuallyNamed = Boolean(parsedExplicitRecord && parsedIdentityDirect);
    const finalTurnRecord = nluResult.entities?.definition_registry_lock ? null : ((parsedRecordIsActuallyNamed ? parsedExplicitRecord : (directRecordIsActuallyNamed ? directIdentityRecord : null)) || recommendationRefinedRecord || (!openAgeRecommendation && strongFuzzyAliasRecord && (!activeEntityIdForFinal || fuzzyHasExplicitTurnEvidence) ? strongFuzzyAliasRecord : null));
    if (finalTurnRecord) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: finalTurnRecord.id || finalTurnRecord.scheme_id,
            scheme_name: finalTurnRecord.name,
            record_type: finalTurnRecord.record_type || (finalTurnRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: parsedRecordIsActuallyNamed ? 'direct' : (directRecordIsActuallyNamed ? 'direct' : 'fuzzy')
        };
        context.activeScheme = finalTurnRecord.record_type === 'Service' || finalTurnRecord._isService ? null : finalTurnRecord;
    }

    // Parser exact-identity lock: once the deterministic parser has matched an
    // actual canonical identity phrase from the current JSON registry, later
    // keyword/fuzzy/search heuristics must not replace it. This remains fully
    // data-driven and contains no scheme-specific names or IDs.
    if (!nluResult.entities?.definition_registry_lock && parsedRecordIsActuallyNamed && parsedExplicitRecord) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: parsedExplicitRecord.id || parsedExplicitRecord.scheme_id,
            scheme_id: parsedExplicitRecord.id || parsedExplicitRecord.scheme_id,
            scheme_name: parsedExplicitRecord.name,
            record_type: parsedExplicitRecord.record_type || (parsedExplicitRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'direct'
        };
        context.activeScheme = parsedExplicitRecord.record_type === 'Service' || parsedExplicitRecord._isService ? null : parsedExplicitRecord;
    }

    // Context-aware eligibility: when an active scheme is already established and
    // the user supplies an age statement without a calculation cue, interpret it as
    // an eligibility input rather than blindly repeating the last calculation.
    const activeContextEntityIdForEligibility = nluResult.entities?.entity_id || context.context?.activeEntity?.id;
    const explicitAgeInCurrentQuestion = /\b(?:age|umar|umr|years? old|saal)\s*(?:is|hai|he|है|की)?\s*[:=]?\s*\d{1,3}\b|\b\d{1,3}\s*(?:years?|saal|वर्ष)\b|उम्र\s*\d{1,3}/i.test(String(question || ''));
    if (activeContextEntityIdForEligibility &&
        explicitAgeInCurrentQuestion &&
        Number.isFinite(Number(nluResult.entities?.age)) &&
        !hasDirectCalculationCue &&
        !/\b(?:subsidy|grant|calculate|calculation|kitna|kitni|amount|loan)\b|सब्सिडी|गणना|कितना|कितनी|राशि|लोन/i.test(String(question || ''))) {
        nluResult.entities = { ...(nluResult.entities || {}), entity_id: String(activeContextEntityIdForEligibility), contextInherited: true };
        nluResult.intent = 'CHECK_ELIGIBILITY';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
    }

    // Concept-definition priority: a dedicated concept_definition record must
    // remain a concept answer on definition questions instead of falling through
    // to the generic service-detail renderer. This is fully data-driven.
    if (isDefinitionTurn && nluResult.entities?.entity_id && nluResult.entities?.entityResolutionSource !== 'definition_registry' && !nluResult.plan?.multiIntent) {
        const resolvedForDefinition = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        if (resolvedForDefinition?.service_subtype === 'concept_definition') {
            nluResult.intent = 'DEFINE_CONCEPT';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['DEFINE_CONCEPT'], multiIntent: false };
        } else if (resolvedForDefinition) {
            // A concrete registry identity already resolved on the current turn
            // must remain an INFO_GET request; a generic concept record must not
            // re-hijack it later in the dispatch pipeline.
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Final field-intent guard: once an entity is known, documents/process/portal
    // requests must remain field requests even if earlier calculation state is
    // present in the same session.
    if (nluResult.entities?.entity_id) {
        const qFinal = String(question || '');
        if (/\b(?:eligible|eligibility|qualify|who can|who can take|who can get|who can apply|kaun\s+le\s+sakta|kaun\s+le\s+sakte|kaun\s+le|kaun\s+apply|le\s+sakta|le\s+sakte|age limit|minimum age|maximum age|kitni\s+umr|kitni\s+umar|umr|umar|age)\b|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु/i.test(qFinal) && !/\b(?:subsidy|grant|calculate|calculation|project cost|investment|loan amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(qFinal)) {
            nluResult.intent = 'CHECK_ELIGIBILITY';
        } else if (/\b(?:docs?|documents?|papers?|proof|kagaz|kaagaz)\b|दस्तावेज|कागजात|कागज|प्रमाण/i.test(qFinal)) {
            nluResult.intent = 'LIST_DOCUMENTS';
        } else if (/\b(?:official\s+portal|portal|website|url)\b|पोर्टल|वेबसाइट/i.test(qFinal)) {
            nluResult.intent = 'ASK_PORTAL';
        } else if (/\b(?:how\s+to\s+apply|application\s+process|process|procedure|apply|application|kaise\s+apply|kaise\s+milega|kaise\s+lein|kaha\s+apply|kesega|kessega|kaisega)\b|आवेदन|प्रक्रिया|पंजीकरण/i.test(qFinal) && !/\b(?:subsidy|calculate|calculation|kitna|kitni)\b|सब्सिडी|गणना/i.test(qFinal)) {
            nluResult.intent = 'ASK_PROCESS';
        }
    }

    // Final definition routing guard: an explicit multi-word registry identity
    // captured for a definition question remains an INFO_GET request. This prevents
    // a generic concept-definition record from re-hijacking the canonical scheme
    // after later semantic passes.
    if (nluResult.entities?.entityResolutionSource === 'definition_registry') {
        nluResult.intent = 'INFO_GET';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
    }

    // Last-mile definition identity lock. Re-evaluate the current question directly
    // against canonical multi-word JSON identities so no later concept/search pass
    // can hijack an explicit phrase such as `ODOP CFC kya hai?`.
    if (isDefinitionTurn) {
        const definitionQuery = normalizedQ;
        const identityHits = (context.allSchemes || []).filter(r => r?.service_subtype !== 'concept_definition').flatMap(r => {
            const vals = [r.id, r.name, r.name_hi, r.short_name, ...(Array.isArray(r.keywords) ? r.keywords : []), ...(Array.isArray(r.colloquial_searches) ? r.colloquial_searches : []), ...(Array.isArray(r.hinglish_queries) ? r.hinglish_queries : [])].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            const hits = vals.filter(v => v.split(/\s+/).length >= 2 && v.length >= 4 && definitionQuery.includes(v));
            if (!hits.length) return [];
            return [{ r, hit: hits.sort((a,b)=>b.length-a.length)[0] }];
        });
        const uniqueDefinitionRecords = [...new Map(identityHits.map(x => [String(x.r.id || x.r.scheme_id), x.r])).values()];
        if (uniqueDefinitionRecords.length === 1) {
            const r = uniqueDefinitionRecords[0];
            nluResult.entities = { ...(nluResult.entities || {}), entity_id: r.id || r.scheme_id, scheme_id: r.id || r.scheme_id, scheme_name: r.name, record_type: r.record_type || (r._isService ? 'Service' : 'Scheme'), entityResolutionSource: 'definition_registry_final' };
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Eligibility questions always keep the active canonical entity. This prevents
    // generic continuation handling from converting queries like "loan kaun le sakta hai"
    // into generic loan-information responses. The rule is data-agnostic.
    if (nluResult.entities?.entity_id && /\b(?:eligible|eligibility|qualify|who can|who can take|who can get|who can apply|kaun le sakta|kaun le sakte|kaun apply|kaun pa sakta|le sakta|le sakte|age limit|age required)\b|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु/i.test(String(question || '')) && !/\b(?:subsidy|grant|calculate|calculation|project cost|investment|loan amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(String(question || ''))) {
        nluResult.intent = 'CHECK_ELIGIBILITY';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
    }

    // FINAL ELIGIBILITY DISPATCH LOCK
    // This must run immediately before dispatch so suite/test ordering or an
    // earlier recommendation/comparison pass cannot downgrade a current-turn
    // eligibility question to INFO_GET. It is deliberately data-agnostic.
    const finalEligibilityQuestion = String(question || '');
    const finalEligibilityCue = /\b(?:eligible|eligibility|qualify|who\s+can|who\s+can\s+take|who\s+can\s+get|who\s+can\s+apply|kaun\s+le\s+sakta|kaun\s+le\s+sakte|kaun\s+le\s+sake|kaun\s+apply|le\s+sakta|le\s+sakte|age\s+limit|minimum\s+age|maximum\s+age|age\s+required)\b|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु/i.test(finalEligibilityQuestion);
    const finalEligibilityCalculationCue = /\b(?:subsidy|grant|calculate|calculation|project\s*cost|investment|loan\s*amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(finalEligibilityQuestion);
    if (nluResult.entities?.entity_id && finalEligibilityCue && !finalEligibilityCalculationCue) {
        nluResult.intent = 'CHECK_ELIGIBILITY';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
    }

    // FINAL UNDERSTANDING-INTENT GUARD
    // Deterministic query parsing and the understanding layer may both resolve a
    // concrete eligibility question. Never let generic continuation logic turn
    // that intent into CALCULATE merely because the sentence also contains the
    // generic word "loan". Calculation still requires a direct calculation cue
    // and the declared calculation inputs of the active canonical record.
    if (questionUnderstanding?.intent === 'CHECK_ELIGIBILITY' && nluResult.entities?.entity_id &&
        !hasDirectCalculationCue &&
        !/\b(?:subsidy|grant|calculate|calculation|project\s*cost|investment|loan\s*amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(String(question || ''))) {
        nluResult.intent = 'CHECK_ELIGIBILITY';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
    }

    // FINAL PRE-DISPATCH CONTEXT GUARD
    // Generic continuation turns stay bound to the active canonical record unless
    // the current question actually names a different canonical record. A weak
    // fuzzy parser match alone is not enough to switch context.
    if (context.context?.activeEntity?.id) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        const currentQuestionNamesDifferentRecord = Boolean(
            effectiveExplicitCurrentEntityId &&
            String(effectiveExplicitCurrentEntityId) !== activeId &&
            allRecordsForResolution.some(r => {
                const rid = String(r.id || r.scheme_id || '').trim();
                if (!rid || rid === activeId) return false;
                const values = [r.id, r.short_name, r.name, r.name_hi]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').trim());
                return values.some(v => v.length >= 4 && normalizedQ.includes(v));
            })
        );
        const allowActiveContext = !currentQuestionNamesDifferentRecord;
        const continuation = Boolean(
            hasActiveCalculationInputMention(question, activeRecord) ||
            nluResult.entities?.user_category ||
            /\b(?:urban|rural|manufacturing|service)\b|शहरी|ग्रामीण|विनिर्माण|सेवा/i.test(String(question || '')) ||
            /(?:project\s*cost|project\s*amount|investment|budget|cost|subsidy|grant|assistance|loan|calculate|calculation|kitna|kitni|paisa|contribution|\b\d+(?:[.,]\d+)?\s*(?:lakh|lac|crore))|प्रोजेक्ट|लागत|निवेश|बजट|सब्सिडी|अनुदान|सहायता|लोन|गणना|कितना|कितनी|पैसा|योगदान|लाख|करोड़/i.test(String(question || ''))
        );
        if (allowActiveContext && activeRecord && continuation && questionUnderstanding?.intent !== 'CHECK_ELIGIBILITY') {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeId,
                scheme_id: activeId,
                scheme_name: activeRecord.name,
                record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme',
                contextInherited: true,
                entityResolutionSource: 'pre_dispatch_active_context'
            };
            nluResult.intent = 'CALCULATE';
            context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;
        }
    }

    // Make business-stage language explicit for the eligibility engine. This
    // keeps phrases such as `existing unit expansion` data-driven without
    // hardcoding a particular scheme.
    if (nluResult.entities && !nluResult.entities.business_type) {
        if (/\b(?:existing|already|expansion|expand|running|purana|purani|वर्तमान|मौजूदा|विस्तार)\b/i.test(String(question || ''))) {
            nluResult.entities.business_type = 'existing';
        } else if (/\b(?:new|naya|nayi|startup|start|shuru|नई|नया|शुरू)\b/i.test(String(question || ''))) {
            nluResult.entities.business_type = 'startup';
        }
    }

    // Eligibility-first guard for existing-unit questions. If the resolved
    // canonical scheme is clearly for a new unit/new enterprise and the user
    // says the business already exists or is being expanded, do not let the
    // calculation branch produce a misleading subsidy/loan calculation.
    // The existing eligibility engine then supplies the scheme-specific reason
    // and, where available, data-backed expansion alternatives.
    const resolvedForBusinessStage = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const businessStageQuestion = String(question || '');
    const asksEligibilityForExisting =
        nluResult.entities?.business_type === 'existing' &&
        resolvedForBusinessStage &&
        /new unit|new micro enterprise|new enterprise|setting up new/i.test([
            resolvedForBusinessStage.eligibility,
            resolvedForBusinessStage.eligibility_hi,
            resolvedForBusinessStage.description,
            resolvedForBusinessStage.description_hi,
            resolvedForBusinessStage.objective,
            resolvedForBusinessStage.objective_why,
            resolvedForBusinessStage.benefits,
            resolvedForBusinessStage.benefits_hi
        ].map(v => Array.isArray(v) ? v.join(' ') : String(v || '')).join(' ')) &&
        /\b(?:eligible|eligibility|qualify|use|use kar|le sakta|mil sakta|apply|application|expansion|expand|विस्तार|पात्र|पात्रता|ले सकता|मिल सकता|आवेदन)\b|\?/i.test(businessStageQuestion);
    if (asksEligibilityForExisting) {
        nluResult.intent = 'CHECK_ELIGIBILITY';
    }

    // Bare financial-field guard: a terse query such as `PMEGP loan`,
    // `PMEGP subsidy`, or `ODOP Margin Money` is an information request, not an
    // amount-based calculation request. Only promote it to CALCULATE when the
    // user supplies a quantity/calculation cue or another calculation input.
    if (!nluResult.plan?.multiIntent && nluResult.entities?.entity_id) {
        const qBareFinancial = String(question || '');
        const hasAmountEntity = nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
        const hasNumericToken = /\b\d+(?:[.,]\d+)?\b/.test(qBareFinancial);
        const hasCalculationQuantifier = /\b(?:how much|kitna|kitni|kitne|calculate|calculation|compute|percentage|percent|rate)\b|कितना|कितनी|कितने|गणना|प्रतिशत/i.test(qBareFinancial);
        const requestedOutput = String(nluResult.plan?.slots?.requested_output || nluResult.entities?.requested_output || '').toLowerCase();
        const knownFinancialOutputs = new Set(['loan','bank_loan','loan_amount','subsidy','grant','own_contribution','contribution','margin_money','assistance','benefit']);
        const requestedFinancialOutput = knownFinancialOutputs.has(requestedOutput) ? requestedOutput : '';
        const financialNoun = /\b(?:loan|subsidy|grant|contribution|margin\s+money)\b|लोन|सब्सिडी|अनुदान|योगदान|मार्जिन\s+मनी/i.test(qBareFinancial);
        const eligibilityCue = /\b(?:eligible|eligibility|qualify|qualified|who|kaun|apply|applicant|chahiye|required|need|zaroori|certificate|pātra|patra|पात्र|पात्रता|कौन|चाहिए|आवश्यक|प्रमाणपत्र)\b/i.test(qBareFinancial);
        const processCue = /\b(?:process|procedure|steps?|how to|kaise|कैसे|प्रक्रिया|कदम)\b/i.test(qBareFinancial);
        const financialField = requestedFinancialOutput || (financialNoun ? 'financial_field' : '');
        if (!hasAmountEntity && !hasNumericToken && financialField && !hasCalculationQuantifier && !eligibilityCue && !processCue && !/\b(?:project|investment|cost|budget|amount)\b|परियोजना|निवेश|लागत|बजट|राशि/i.test(qBareFinancial)) {
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Final single-intent calculation lock. The user may provide all declared
    // calculation inputs without literally saying `calculate` (for example,
    // `MYSY me 10 lakh manufacturing project` or `ODOP CFC me 4 crore ... SPV share`).
    // Resolve only from current JSON identity evidence and never override a
    // multi-intent plan or an explicit portal/process/eligibility intent.
    const singleIntentPlan = !nluResult.plan?.multiIntent;
    const calculationCue = /\b(?:calculate|calculation|compute|subsidy|grant|funding|contribution|share|hissa|state\s+share|spv|margin\s+money|loan\s+amount|kitna|kitni|paisa|amount)\b|सब्सिडी|अनुदान|गणना|योगदान|हिस्सा|राज्य\s+हिस्सा|मार्जिन\s+मनी|ऋण|कितना|कितनी|पैसा/i.test(String(question || ''));
    const amountAndProjectCue = /\b\d+(?:[.,]\d+)?\s*(?:lakh|lac|crore)\b/i.test(String(question || '')) && /\b(?:project|manufacturing|service|scheme|share|contribution|loan|subsidy|margin|funding)\b|परियोजना|विनिर्माण|सेवा|हिस्सा|योगदान|लोन|सब्सिडी/i.test(String(question || ''));
    const calculationIntentSignal = calculationCue || amountAndProjectCue;
    const calculationSubjectId = nluResult.entities?.entity_id || (explicitSubjectRecord?.id || explicitSubjectRecord?.scheme_id) || (directIdentityRecord?.id || directIdentityRecord?.scheme_id) || null;
    const calculationSubject = calculationSubjectId
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(calculationSubjectId))
        : null;
    if (singleIntentPlan && calculationIntentSignal && calculationSubject?.calculation &&
        !['ASK_PORTAL','CHECK_ELIGIBILITY','COMPARE_SCHEMES','RECOMMEND_SCHEME'].includes(String(nluResult.intent || '')) &&
        !/\b(?:portal|website|url|documents?|papers?|proof|process|apply|application)\b/i.test(String(question || ''))) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: calculationSubject.id || calculationSubject.scheme_id,
            scheme_id: calculationSubject.id || calculationSubject.scheme_id,
            scheme_name: calculationSubject.name || calculationSubject.scheme_name,
            record_type: calculationSubject.record_type || (calculationSubject._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: nluResult.entities?.entity_id ? (nluResult.entities?.entityResolutionSource || 'current_record_calculation_lock') : 'calculation_identity_lock'
        };
        nluResult.intent = 'CALCULATE';
    }

    // Final current-turn subject lock immediately before dispatch. Earlier
    // resolver/search stages can still discover a secondary scheme mention; if
    // the question's grammatical subject was a single explicit scheme, restore
    // that canonical record so a phrase such as `MUDRA ... PMEGP formula` cannot
    // route into PMEGP. Comparison requests already return through the dedicated
    // comparison path before reaching this dispatch block.
    const currentEntityForFinalSubjectGuard = nluResult.entities?.entity_id
        ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
        : null;
    const finalConceptSubjectMustNotOverwriteConcrete = Boolean(
        explicitSubjectRecord?.service_subtype === 'concept_definition' &&
        currentEntityForFinalSubjectGuard &&
        currentEntityForFinalSubjectGuard.service_subtype !== 'concept_definition'
    );
    if (explicitSubjectRecord && !detectExplicitComparisonRequest(question, nluResult) && !finalConceptSubjectMustNotOverwriteConcrete) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: explicitSubjectRecord.id || explicitSubjectRecord.scheme_id,
            scheme_id: explicitSubjectRecord.id || explicitSubjectRecord.scheme_id,
            scheme_name: explicitSubjectRecord.name || explicitSubjectRecord.scheme_name,
            record_type: explicitSubjectRecord.record_type || (explicitSubjectRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'explicit_subject_final'
        };
        context.activeScheme = explicitSubjectRecord._isService || explicitSubjectRecord.record_type === 'Service' ? null : explicitSubjectRecord;
        if (!/\b(?:compare|comparison|vs|versus|difference|fark|better|तुलना|अंतर|फर्क|कौन बेहतर)\b/i.test(question)) {
            if (!nluResult.plan?.multiIntent) {
                // Preserve an eligibility/info intent if it was already selected;
                // otherwise let the subject's actual calculation availability decide.
                if (!['CHECK_ELIGIBILITY','COMPARE_SCHEMES','RECOMMEND_SCHEME','LOW_CONFIDENCE_CATEGORY_QUERY'].includes(String(nluResult.intent || ''))) {
                    // Preserve an already-established single-intent CALCULATE
                    // decision. The earlier calculation-intent lock deliberately
                    // supports natural queries such as `MYSY me 10 lakh
                    // manufacturing project`, which may not contain the literal
                    // words `calculate`/`kitna`/`subsidy`. The final subject lock
                    // must not downgrade that decision back to INFO_GET.
                    if (String(nluResult.intent || '').toUpperCase() !== 'CALCULATE') {
                        nluResult.intent = explicitSubjectRecord.calculation && /\b(?:calculate|calculation|kitna|kitni|amount|project cost|subsidy|loan|paisa)\b|गणना|कितना|कितनी|राशि|सब्सिडी|लोन|पैसा/i.test(question)
                            ? 'CALCULATE'
                            : 'INFO_GET';
                    }
                }
            }
        }
    }

    // FINAL ENTITY-INDEPENDENT ELIGIBILITY LOCK
    // Resolve the canonical subject directly from the current question when a
    // clear eligibility phrase is present but earlier NLU stages have not yet
    // attached entity_id. This is deliberately registry-driven so it works for
    // MUDRA, PMEGP, MYSY, CM-YUVA, or any future scheme aliases.
    {
        const qElig = String(question || '').toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
        const eligibilityCue = /\b(?:eligible|eligibility|qualify|who\s+can|who\s+can\s+take|who\s+can\s+get|who\s+can\s+apply|kaun\s+le\s+sakta|kaun\s+le\s+sakte|kaun\s+le\s+sake|kaun\s+apply|le\s+sakta|le\s+sakte|age\s+limit|age\s+required)\b|पात्र|पात्रता|कौन\s+पात्र|उम्र|आयु/i.test(qElig);
        const calculationCue = /\b(?:subsidy|grant|calculate|calculation|project\s*cost|investment|loan\s*amount|funding|contribution)\b|सब्सिडी|अनुदान|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान/i.test(qElig);
        if (eligibilityCue && !calculationCue && !nluResult.entities?.entity_id) {
            const hits = (context.allSchemes || []).map(raw => {
                const aliases = [raw.id, raw.short_name, raw.name, raw.name_hi,
                    ...(Array.isArray(raw.keywords) ? raw.keywords : []),
                    ...(Array.isArray(raw.aliases) ? raw.aliases : []),
                    ...(Array.isArray(raw.synonyms) ? raw.synonyms : []),
                    ...(Array.isArray(raw.colloquial_searches) ? raw.colloquial_searches : [])]
                    .filter(Boolean)
                    .map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim())
                    .filter(v => v.length >= 3);
                const hit = aliases.filter(a => qElig.includes(a)).sort((a,b) => b.length - a.length)[0];
                return hit ? { raw, hit } : null;
            }).filter(Boolean).sort((a,b) => b.hit.length - a.hit.length);
            if (hits.length) {
                const target = hits[0].raw;
                nluResult.entities = {
                    ...(nluResult.entities || {}),
                    entity_id: target.id || target.scheme_id,
                    scheme_id: target.id || target.scheme_id,
                    scheme_name: target.name || target.scheme_name,
                    record_type: target.record_type || (target._isService ? 'Service' : 'Scheme'),
                    entityResolutionSource: 'final_eligibility_identity'
                };
                nluResult.intent = 'CHECK_ELIGIBILITY';
                nluResult.plan = { ...(nluResult.plan || {}), intents: ['CHECK_ELIGIBILITY'], multiIntent: false };
            }
        }
    }

    // Last-mile concrete definition short-circuit. Once an explicit concrete
    // registry record has been established for a definition-style question,
    // render that record directly so downstream calculation/concept heuristics
    // cannot reinterpret identity-bearing names such as `margin money`.
    if (isDefinitionTurn && nluResult.entities?.entity_id && !nluResult.plan?.multiIntent) {
        const target = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
        const directAmountCue = /\b(?:calculate|calculation|compute|project\s+cost|investment|loan\s+amount|funding|contribution|share)\b|गणना|परियोजना\s*लागत|निवेश|ऋण\s*राशि|फंडिंग|योगदान|हिस्सा/i.test(String(question || '')) || nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
        const fieldRequestCue = /\b(?:eligibility|eligible|qualify|age\s+limit|minimum\s+age|maximum\s+age|documents?|papers?|proof|process|procedure|apply|application|portal|website|url)\b|पात्रता|पात्र|उम्र|आयु|दस्तावेज|कागजात|प्रक्रिया|आवेदन|पोर्टल/i.test(String(question || ''));
        if (target && target.service_subtype !== 'concept_definition' && !directAmountCue && !fieldRequestCue) {
            const detailed = target.record_type === 'Service' || target._isService
                ? await buildDetailedServiceResponse(target, lang)
                : await buildDetailedSchemeResponse(target, lang);
            detailed.mode = target.record_type === 'Service' || target._isService ? 'service_detail_full' : 'scheme_detail_full';
            detailed.intent = 'INFO_GET';
            detailed.scheme = target;
            detailed.updatedContext = { ...updatedContext, activeEntity: { type: target.record_type === 'Service' || target._isService ? 'service' : 'scheme', id: target.id || target.scheme_id }, activeEntities: null };
            return detailed;
        }
    }

    // Final bare-financial-field guard immediately before dispatch. Earlier
    // heuristic layers can promote a noun-only `PMEGP loan/subsidy` turn back to
    // CALCULATE; do not ask calculation inputs unless the user actually asks for
    // a quantity/calculation or supplies a numeric/project input.
    if (!nluResult.plan?.multiIntent && nluResult.entities?.entity_id) {
        const qFinal = String(question || '');
        const hasAmountFinal = nluResult.entities?.amount != null || nluResult.entities?.project_cost != null;
        const hasNumberFinal = /\b\d+(?:[.,]\d+)?\b/.test(qFinal);
        const asksQuantityFinal = /\b(?:how much|kitna|kitni|kitne|calculate|calculation|compute|percentage|percent|rate)\b|कितना|कितनी|कितने|गणना|प्रतिशत/i.test(qFinal);
        const requestedOutputFinal = String(nluResult.plan?.slots?.requested_output || nluResult.entities?.requested_output || '').toLowerCase();
        const knownFinancialOutputsFinal = new Set(['loan','bank_loan','loan_amount','subsidy','grant','own_contribution','contribution','margin_money','assistance','benefit']);
        const requestedFinancialOutputFinal = knownFinancialOutputsFinal.has(requestedOutputFinal) ? requestedOutputFinal : '';
        const financialNounFinal = requestedFinancialOutputFinal || (/\b(?:loan|subsidy|grant|contribution|margin\s+money)\b|लोन|सब्सिडी|अनुदान|योगदान|मार्जिन\s+मनी/i.test(qFinal) ? 'financial_field' : '');
        const eligibilityCueFinal = /\b(?:eligible|eligibility|qualify|qualified|who|kaun|apply|applicant|chahiye|required|need|zaroori|certificate|patra|पात्र|पात्रता|कौन|चाहिए|आवश्यक|प्रमाणपत्र)\b/i.test(qFinal);
        const processCueFinal = /\b(?:process|procedure|steps?|how to|kaise|कैसे|प्रक्रिया|कदम)\b/i.test(qFinal);
        const hasNonQuantityCalculationInput = /\b(?:urban|rural|manufacturing|service|special|general)\b|शहरी|ग्रामीण|विनिर्माण|सेवा|विशेष|सामान्य/i.test(qFinal);
        if (financialNounFinal && !hasAmountFinal && !hasNumberFinal && !asksQuantityFinal && !eligibilityCueFinal && !processCueFinal && !hasNonQuantityCalculationInput && !/\b(?:project|investment|cost|budget|amount)\b|परियोजना|निवेश|लागत|बजट|राशि/i.test(qFinal)) {
            nluResult.intent = 'INFO_GET';
            nluResult.plan = { ...(nluResult.plan || {}), intents: ['INFO_GET'], multiIntent: false };
        }
    }

    // Recommendation lock: age/budget/goal context must not become a
    // calculation input merely because a downstream resolver found a numeric
    // field on a candidate scheme. A calculation requires an explicit
    // amount-based intent; recommendation language remains authoritative.
    const recommendationPlanSignal = (parserIntentBeforeRuntimeRouting === 'RECOMMEND_SCHEME' || nluResult.intent === 'RECOMMEND_SCHEME' || nluResult.plan?.intents?.includes?.('RECOMMEND_SCHEME')) && !(nluResult.plan?.intents || []).includes('CALCULATE');
    const recommendationDirectCalcSignal = /\b(?:calculate|calculation|compute|how much|kitna|kitni|kitne|paisa|amount|subsidy\s+(?:kitni|kitna|how much)|loan\s+amount|contribution\s+(?:kitna|kitni)|percentage|percent)\b|गणना|कितना|कितनी|कितने|पैसा|राशि|सब्सिडी\s*(?:कितनी|कितना)|ऋण\s*राशि|योगदान\s*(?:कितना|कितनी)|प्रतिशत/i.test(String(question || ''));
    if (recommendationPlanSignal && !recommendationDirectCalcSignal) {
        nluResult.intent = 'RECOMMEND_SCHEME';
        nluResult.plan = { ...(nluResult.plan || {}), intents: ['RECOMMEND_SCHEME'], multiIntent: false };
    }

    // Final advisor-bundle lock after all legacy heuristics: retain the user's
    // end-to-end recommendation intent and prevent a topic-level entity from
    // turning the request into a documents/process response. A concrete scheme
    // calculation is the deliberate exception: keep the resolved scheme and
    // route it to CALCULATE rather than letting `subsidy`/`kitna` look like a
    // generic advisor bundle.
    if (nluResult.entities?.advisor_bundle) {
        const qAdvisorFinal = String(question || '');
        const hasExplicitSchemeCalcFinal = Boolean(
            nluResult.entities?.entity_id &&
            /\b(?:calculate|calculation|compute|how\s+much|subsidy|grant|loan\s+amount|funding|contribution|share|percentage|rate|kitna|kitni|hissa|yogdan)\b|गणना|सब्सिडी|अनुदान|ऋण\s+राशि|फंडिंग|योगदान|हिस्सा|प्रतिशत|कितना|कितनी|राशि/i.test(qAdvisorFinal)
        );
        if (hasExplicitSchemeCalcFinal) {
            nluResult.intent = 'CALCULATE';
            delete nluResult.entities.advisor_bundle;
        } else {
            nluResult.intent = 'RECOMMEND_SCHEME';
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
        }
    }

    // Absolute last-mile advisor guard: preserve a true end-to-end request even
    // when an earlier semantic planner attached a generic numeric calculation
    // intent. This activates only when the user has NOT explicitly named a
    // canonical scheme, so scheme-specific calculations remain untouched.
    {
        const qAdvisorAbsolute = String(question || '');
        const advisorBundleAbsolute = /\b(?:mere\s+liye|for\s+me|best\s+scheme|best\s+schemes|suitable|recommend|recommended)\b|मेरे\s+लिए|सबसे\s+अच्छी|उपयुक्त|सुझाव/i.test(qAdvisorAbsolute)
            && /\b(?:documents?|papers?|subsidy|grant|kahan\s+apply|where\s+to\s+apply|how\s+to\s+apply)\b|दस्तावेज|सब्सिडी|अनुदान|कहाँ\s+आवेदन|कहां\s+आवेदन|कहां\s+अप्लाई|कहाँ\s+अप्लाई/i.test(qAdvisorAbsolute)
            && /\b(?:business|enterprise|unit|investment|project|start|starting|startup|textile|garment|handloom|powerloom|silk)\b|व्यवसाय|उद्यम|इकाई|निवेश|परियोजना|शुरू|टेक्सटाइल|वस्त्र|हैंडलूम|पावरलूम|रेशम/i.test(qAdvisorAbsolute);
        const explicitCanonicalSchemeAbsolute = Boolean(nluResult.entities?.entity_id || nluResult.entities?.scheme_name) && (context.allSchemes || []).some(r => {
            const vals = [r.id, r.short_name, r.name, r.name_hi].filter(Boolean).map(v => String(v).toLowerCase().normalize('NFKC').replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim());
            return vals.some(v => v.length >= 4 && qAdvisorAbsolute.toLowerCase().includes(v));
        });
        if (advisorBundleAbsolute && !explicitCanonicalSchemeAbsolute) {
            nluResult.intent = 'RECOMMEND_SCHEME';
            nluResult.entities = { ...(nluResult.entities || {}), advisor_bundle: true, recommendation_context: { ...(nluResult.entities?.recommendation_context || {}), specific: true, advisorBundle: true } };
            delete nluResult.entities.entity_id;
            delete nluResult.entities.scheme_name;
            delete nluResult.entities.record_type;
            delete nluResult.entities.candidates;
            delete nluResult.entities.scheme_candidates;
            delete nluResult.entities.ambiguous_candidates;
            delete nluResult.entities.ambiguous_candidate_records;
        }
    }

    switch (nluResult.intent) {
        case 'ASK_PORTAL': {
            const resolvedId = nluResult.entities?.entity_id;
            const raw = resolvedId ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(resolvedId)) : null;
            if (raw) {
                // Portal-only requests must stay scoped to the requested field.
                // Do not expand them into a full scheme/service profile.
                const portal = buildPortalResponse(raw, lang);
                portal.scheme = raw;
                portal.updatedContext = {
                    ...updatedContext,
                    activeEntity: {
                        type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme',
                        id: raw.id || raw.scheme_id
                    },
                    activeEntities: null
                };
                return portal;
            }
            break;
        }
        case 'CALCULATE': {
            const resolvedId = nluResult.entities?.entity_id || context.context?.activeEntity?.id;
            const records = context.allSchemes || [...(context.schemes || []), ...(context.services || [])];
            const raw = resolvedId
                ? records.find(r => String(r.id || r.scheme_id) === String(resolvedId))
                : null;
            // Bind calculations to the exact canonical record resolved for this
            // turn. This prevents a valid NLU/entity resolution from falling
            // back to a stale/absent activeScheme in the surrounding session.
            const calcContext = {
                ...context,
                activeScheme: raw && !(raw._isService || raw.record_type === 'Service') ? raw : context.activeScheme
            };
            const calcResult = await handleCalculation(nluResult, lang, calcContext);
            if (calcResult && !calcResult.mode) calcResult.mode = 'calculation';

            const calcReply = String(calcResult?.reply || '');
            const noCalc = !nluResult.plan?.multiIntent && (
                /couldn['’]?t find a calculable scheme|no calculation|calculable scheme|कोई उपयुक्त गणना|गणना नियम/i.test(calcReply) ||
                (raw && !raw.calculation && calcResult?.mode === 'info_get')
            );
            if (raw && noCalc && !raw.calculation) {
                const requested = buildRequestedFieldResponse(raw, question, lang);
                if (requested) {
                    requested.updatedContext = { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
                    return requested;
                }
                if (/\b(?:subsidy|grant|assistance|benefit|benefits|fayda|fayde)\b|सब्सिडी|अनुदान|सहायता|लाभ|फायदा/i.test(String(question || ''))) {
                    const name = lang === 'hi' ? (raw.name_hi || raw.name) : raw.name;
                    const subsidyData = raw.subsidy_details || raw.subsidy_percentage || raw.central_assistance || null;
                    const reply = subsidyData
                        ? (lang === 'hi' ? `**${name}** की संरचित सहायता/सब्सिडी जानकारी: ${subsidyData}` : `Structured subsidy/assistance information for **${name}**: ${subsidyData}`)
                        : (lang === 'hi' ? `**${name}** के लिए वर्तमान JSON डेटा में कोई अलग amount-based subsidy calculation उपलब्ध नहीं है। उपलब्ध लाभ/वित्तीय जानकारी ऊपर दर्ज संरचित डेटा में है।` : `The current JSON data does not define a separate amount-based subsidy calculation for **${name}**. Its available benefits/financial information remains the source of truth.`);
                    return { reply, mode: 'info_get', score: 90, scheme: raw, updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null } };
                }
                if (raw && !raw.calculation) {
                    const name = lang === 'hi' ? (raw.name_hi || raw.name) : raw.name;
                    const reply = lang === 'hi'
                        ? `### ℹ️ गणना उपलब्ध नहीं है\n\n**${name}** के वर्तमान सत्यापित डेटा में इस तरह की **amount-based calculation** परिभाषित नहीं है। इसलिए मैं किसी दूसरी योजना का formula लागू नहीं करूँगा।\n\nयदि आप इसी योजना की उपलब्ध वित्तीय सीमा/लाभ जानना चाहते हैं, तो मैं वही जानकारी दिखा सकता हूँ।`
                        : `### ℹ️ Calculation not available\n\nThe current verified record for **${name}** does not define this kind of **amount-based calculation**. I will not apply another scheme's formula.\n\nI can instead show the financial limits/benefits explicitly available for this scheme.`;
                    return { reply, mode: 'info_get', score: 95, scheme: raw, updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null } };
                }
            }
            // Result contract: every successful calculation, including a
            // context-inherited follow-up, must expose the exact canonical
            // record used for the calculation. Without this, callers can see
            // a correct calculation but lose `result.scheme.id` in the same turn.
            if (raw && !calcResult.scheme) calcResult.scheme = raw;
            calcResult.updatedContext = {
                ...updatedContext,
                ...(calcResult.updatedContext || {}),
                ...(calcResult.inputs ? { calculationInputs: calcResult.inputs } : {}),
                calculationMissingInputs: Array.isArray(calcResult?.missingInputs)
                    ? [...new Set(calcResult.missingInputs.map(String))]
                    : null
            };
            return calcResult;
        }

        case 'COMPARE_SCHEMES': {
            const compResult = await handleComparison(nluResult, lang, context);
            if (compResult) {
                compResult.updatedContext = { ...updatedContext, ...(compResult.updatedContext || {}) };
                return compResult;
            }
            return {
                reply: lang === 'hi'
                    ? 'तुलना के लिए मुझे दो योजनाओं के नाम चाहिए। कृपया दोनों योजनाओं के नाम स्पष्ट बताइए।'
                    : 'I need two scheme names to compare. Please specify both names clearly.',
                mode: 'fallback',
                score: 0
            };
        }

        case 'LOW_CONFIDENCE_CATEGORY_QUERY': {
            return {
                reply: lang === 'hi'
                    ? 'आप किस प्रकार की योजना चाहते हैं? कृपया अपना उद्देश्य, व्यवसाय का प्रकार, उम्र, अनुमानित राशि या योजना/सेवा का नाम बताइए, ताकि मैं सही विकल्प चुन सकूँ।'
                    : 'Please tell me your goal, business type, age, approximate amount, or the scheme/service name so I can identify the right option.',
                mode: 'clarification_needed',
                score: 80,
                updatedContext
            };
        }

        case 'AMBIGUOUS_COMPARISON_TARGET': {
            const groups = Array.isArray(nluResult.entities?.ambiguous_comparison_groups)
                ? nluResult.entities.ambiguous_comparison_groups.filter(g => Array.isArray(g?.candidates) && g.candidates.length > 1)
                : [];
            if (groups.length > 1) {
                const fixedEntities = Array.isArray(nluResult.entities?.comparison_fixed_entities) ? nluResult.entities.comparison_fixed_entities : [];
                const pendingClarification = {
                    kind:'comparison_multi_selection',
                    groups: groups.slice(0,3).map(g => ({key:g.key,label:g.label || g.key,candidates:g.candidates.slice(0,6).map(c => ({id:c.id,name:c.name,type:c.type || 'scheme'}))})),
                    fixedEntities: fixedEntities.slice(0,2),
                    createdFrom:String(question || '').trim()
                };
                return {
                    reply: lang === 'hi' ? 'तुलना के लिए प्रत्येक अस्पष्ट नाम से एक योजना चुनें।' : 'Please choose one scheme for each ambiguous comparison name.',
                    mode:'clarification_needed', candidates:groups[0].candidates.slice(0,6).map(c=>({id:c.id,name:c.name,type:c.type || 'scheme'})), comparisonAmbiguity:true, comparisonMultiAmbiguity:true, comparisonGroups:pendingClarification.groups, comparisonFixedEntities:fixedEntities.slice(0,2), score:95, updatedContext:{...updatedContext,pendingClarification}
                };
            }
            const candidateRecords = Array.isArray(nluResult.entities?.ambiguous_candidate_records)
                ? nluResult.entities.ambiguous_candidate_records
                : [];
            const candidates = candidateRecords.slice(0, 6).map(c => ({ id:c.id, name:c.name, type:c.type || 'scheme' }));
            const fixedEntities = Array.isArray(nluResult.entities?.comparison_fixed_entities)
                ? nluResult.entities.comparison_fixed_entities
                : [];
            const pendingClarification = candidates.length ? {
                kind: 'comparison_entity_selection',
                candidates,
                fixedEntities: fixedEntities.slice(0, 2),
                createdFrom: String(question || '').trim()
            } : null;
            const fixedNames = fixedEntities.map(x => x.name).filter(Boolean);
            return {
                reply: lang === 'hi'
                    ? `तुलना के लिए \`ODOP\` से आप किस योजना को ${fixedNames.length ? `इन ${fixedNames.join(' और ')} के साथ ` : ''}चुनना चाहते हैं? नीचे से विकल्प चुनें:`
                    : `Which scheme under the ambiguous term do you want to compare ${fixedNames.length ? `with ${fixedNames.join(' and ')}` : ''}? Please choose an option below:`,
                mode: 'clarification_needed',
                candidates,
                comparisonAmbiguity: true,
                comparisonFixedEntities: fixedEntities.slice(0, 2),
                score: 95,
                updatedContext: { ...updatedContext, pendingClarification }
            };
        }

        case 'AMBIGUOUS_SCHEME_MATCH': {
            const candidateRecords = Array.isArray(nluResult.entities?.ambiguous_candidate_records)
                ? nluResult.entities.ambiguous_candidate_records
                : (nluResult.entities?.candidates || []).filter(Boolean);
            const recommendedId = nluResult.entities?.ambiguous_recommended_id ? String(nluResult.entities.ambiguous_recommended_id) : (candidateRecords[0]?.id ? String(candidateRecords[0].id) : null);
            const candidates = candidateRecords.slice(0, 6).map(c => ({
                id: c.id,
                name: c.name,
                type: c.type || 'scheme',
                ...(recommendedId && String(c.id) === recommendedId ? { recommended: true } : {})
            }));
            const names = candidates.map(c => c.name).filter(Boolean);
            const recommended = candidates.find(c => c.recommended === true);
            const pendingClarification = candidates.length ? {
                kind: 'entity_selection',
                candidates,
                createdFrom: String(question || '').trim()
            } : null;
            return {
                // Candidate names are rendered by the frontend from `candidates`.
                // Do not duplicate the same list inside `reply`.
                reply: lang === 'hi'
                    ? `${recommended?.name ? `आपके बताए उद्देश्य के आधार पर **${recommended.name}** सबसे प्रासंगिक दिख रही है; फिर भी कृपया नीचे से सही योजना चुनें।` : 'आपके प्रश्न से कई योजनाएं मेल खा रही हैं। कृपया नीचे से सही योजना चुनें।'}`
                    : `${recommended?.name ? `Based on your stated purpose, **${recommended.name}** appears most relevant; please still choose the scheme you mean.` : 'Multiple schemes match your wording. Please choose the scheme you mean.'}`,
                mode: 'clarification_needed',
                candidates,
                score: 80,
                updatedContext: { ...updatedContext, pendingClarification }
            };
        }

        case 'DEFINE_CONCEPT': {
            if (nluResult.entities?.entity_id) {
                const conceptRaw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id));
                if (conceptRaw?.service_subtype === 'concept_definition') {
                    const conceptResult = await handleConceptDefinition(question, null, lang);
                    if (conceptResult) {
                        conceptResult.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: conceptRaw.id } };
                        return conceptResult;
                    }
                }
                nluResult.intent = 'INFO_GET';
                break;
            }
            const conceptResult = await handleConceptDefinition(question, null, lang);
            if (conceptResult) {
                conceptResult.updatedContext = { ...updatedContext };
                return conceptResult;
            }
            return {
                reply: lang === 'hi'
                    ? 'इस अवधारणा की स्पष्ट जानकारी वर्तमान knowledge base में उपलब्ध नहीं मिली। कृपया अवधारणा/शब्द का नाम थोड़ा और स्पष्ट करें।'
                    : 'I could not find a matching concept in the current knowledge base. Please specify the concept or term more clearly.',
                mode: 'clarification_needed',
                score: 70,
                updatedContext
            };
        }

        case 'INFO_GET': {
            const resolvedId = nluResult.entities?.entity_id;
            if (resolvedId) {
                const raw = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(resolvedId));
                if (raw) {
                    const requestedField = buildRequestedFieldResponse(raw, question, lang);
                    if (requestedField) {
                        requestedField.updatedContext = { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
                        return requestedField;
                    }
                    const result = raw.record_type === 'Service' || raw._isService
                        ? buildDetailedServiceResponse(raw, lang)
                        : buildDetailedSchemeResponse(raw, lang);
                    result.updatedContext = { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' || raw._isService ? 'service' : 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
                    result.scheme = raw;
                    if (/\bformula\b|सूत्र/i.test(String(question || '')) && /(?:mat|not|don't|do not|नहीं|मत)/i.test(String(question || ''))) {
                        result.reply += lang === 'hi'
                            ? `\n\nℹ️ इस प्रश्न में दूसरी योजना का formula इस योजना पर लागू नहीं किया गया है; उत्तर केवल वर्तमान **${raw.name_hi || raw.name}** के नियमों/डेटा पर आधारित है।`
                            : `\n\nℹ️ The formula of another scheme is not being applied here; this answer uses only the rules/data of **${raw.name || raw.name_hi}**.`;
                    }
                    return result;
                }
            }

            const serviceResults = searchAndFilterSchemes(question, context.services, { limit: getSearchConfig().targetedLimit, minScore: getSearchConfig().targetedMinScore });
            const schemeResults = searchAndFilterSchemes(question, context.schemes, { limit: getSearchConfig().targetedLimit, minScore: getSearchConfig().targetedMinScore });
            const topServices = serviceResults.filter(x => x.score >= 700);
            if (topServices.length === 1) {
                const raw = topServices[0]._raw || topServices[0];
                const result = buildDetailedServiceResponse(raw, lang);
                result.updatedContext = { ...updatedContext, activeEntity: { type: 'service', id: raw.id || raw.scheme_id }, activeEntities: null };
                result.scheme = raw;
                return result;
            }
            if (schemeResults.length === 0) {
                return { reply: lang === 'hi' ? 'कृपया योजना या सेवा का नाम स्पष्ट बताइए।' : 'Please specify the scheme or service name clearly.', mode: 'clarification_needed', score: 0 };
            }
            if (schemeResults.length > 1 && schemeResults[0].score < schemeResults[1].score * 1.5) {
                const names = schemeResults.slice(0, 3).map(x => x.name).join(', ');
                return { reply: lang === 'hi' ? `आप किस योजना के बारे में जानना चाहते हैं? आपके प्रश्न से कई योजनाएं मेल खा रही हैं: ${names}। कृपया स्पष्ट करें।` : `Which scheme are you referring to? Your query matches multiple schemes: ${names}. Please clarify.`, mode: 'clarification_needed', score: 80 };
            }
            const raw = schemeResults[0]._raw || schemeResults[0];
            const result = buildDetailedSchemeResponse(raw, lang);
            result.updatedContext = { ...updatedContext, activeEntity: { type: 'scheme', id: raw.id || raw.scheme_id }, activeEntities: null };
            result.scheme = raw;
            return result;
        }

        case 'LIST_DOCUMENTS': {
            const raw = nluResult.entities?.entity_id
                ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
                : (context.activeScheme?._raw || context.activeScheme || null);
            if (!raw) {
                return { reply: lang === 'hi' ? 'कृपया योजना या सेवा का नाम बताइए ताकि मैं आवश्यक दस्तावेज़ बता सकूँ।' : 'Please specify the scheme or service so I can provide the required documents.', mode: 'clarification_needed' };
            }
            const docs = raw.required_documents || raw.documents_required || raw.documents;
            if (!docs || (Array.isArray(docs) && docs.length === 0)) {
                return { reply: lang === 'hi' ? 'वर्तमान डेटा में इस योजना/सेवा के आवश्यक दस्तावेज़ उपलब्ध नहीं हैं।' : 'Required document information is not available in the current data.', mode: 'documents', scheme: raw, updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' ? 'service' : 'scheme', id: raw.id || raw.scheme_id } } };
            }
            const list = Array.isArray(docs) ? docs.map(x => `• ${x}`).join('\n') : `• ${docs}`;
            return { reply: lang === 'hi' ? `**${raw.name_hi || raw.name}** के लिए आवश्यक दस्तावेज़:\n\n${list}` : `Required documents for **${raw.name}**:\n\n${list}`, mode: 'documents', score: 95, scheme: raw, updatedContext: { ...updatedContext, activeEntity: { type: raw.record_type === 'Service' ? 'service' : 'scheme', id: raw.id || raw.scheme_id } } };
        }

        case 'ASK_PROCESS': {
            const raw = nluResult.entities?.entity_id
                ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
                : (context.activeScheme?._raw || context.activeScheme || null);
            if (!raw) {
                return { reply: lang === 'hi' ? 'कृपया योजना या सेवा का नाम बताइए ताकि मैं आवेदन प्रक्रिया बता सकूँ।' : 'Please specify the scheme or service so I can provide its process.', mode: 'clarification_needed' };
            }
            return buildProcessFlowResponse(raw, lang, updatedContext);
        }

        case 'CHECK_ELIGIBILITY': {
            const explicitElig = nluResult.entities?.entity_id
                ? (context.schemes || []).find(r => String(r.id || r.scheme_id) === String(nluResult.entities.entity_id))
                : null;
            const activeElig = !explicitElig && context.activeScheme && context.activeScheme._raw ? context.activeScheme :
                (!explicitElig && context.activeScheme ? context.activeScheme : null);
            const targetSchemeForElig = explicitElig ? (explicitElig._raw || explicitElig) :
                (activeElig ? (activeElig._raw || activeElig) : searchScheme(question, context.schemes));
            if (targetSchemeForElig) {
                const rawEligibilityScheme = targetSchemeForElig._raw || targetSchemeForElig;
                const eligibilityEntities = nluResult.entities || {};
                const hasExplicitAge =
                    eligibilityEntities.age !== null &&
                    eligibilityEntities.age !== undefined &&
                    Number.isFinite(Number(eligibilityEntities.age));

                const hasPersonalEligibilityInputs =
                    hasExplicitAge ||
                    Boolean(eligibilityEntities.user_category) ||
                    Boolean(eligibilityEntities.sector) ||
                    Boolean(eligibilityEntities.business_type);

                // A plain "who is eligible?" question is answered directly from
                // the JSON eligibility field. Personal eligibility is evaluated
                // only when the user supplies personal inputs.
                if (!hasPersonalEligibilityInputs) {
                    const rawScheme = rawEligibilityScheme;
                    const eligibilityData = lang === 'hi'
                        ? (rawScheme.eligibility_hi || rawScheme.eligibility)
                        : (rawScheme.eligibility || rawScheme.eligibility_hi);

                    if (eligibilityData && (
                        Array.isArray(eligibilityData)
                            ? eligibilityData.length > 0
                            : String(eligibilityData).trim().length > 0
                    )) {
                        const schemeName = lang === 'hi'
                            ? (rawScheme.name_hi || rawScheme.name)
                            : rawScheme.name;
                        const eligibilityPoints = Array.isArray(eligibilityData)
                            ? eligibilityData.map(e => `• ${e}`).join('\n')
                            : `• ${eligibilityData}`;

                        const reply = lang === 'hi'
                            ? `**${schemeName}** के लिए सामान्य पात्रता मानदंड निम्नलिखित हैं:\n\n${eligibilityPoints}`
                            : `The general eligibility criteria for **${schemeName}** are as follows:\n\n${eligibilityPoints}`;

                        return {
                            reply,
                            mode: 'eligibility_info',
                            score: 95,
                            scheme: rawScheme,
                            updatedContext: { ...updatedContext, activeEntity: { type: 'scheme', id: rawScheme.id || rawScheme.scheme_id }, activeEntities: null }
                        };
                    }
                }

                const eligResult = await checkEligibility(nluResult, targetSchemeForElig, lang);
                const eligibilityScheme = rawEligibilityScheme;
                eligResult.scheme = eligibilityScheme;
                // When an existing-unit user is ineligible for a new-unit scheme,
                // surface a small, data-backed set of alternative schemes instead
                // of stopping at the negative eligibility result.
                if (!eligResult.isEligible && eligibilityEntities.business_type === 'existing') {
                    const alternativePool = (context.schemes || []).filter(r => String(r.id || r.scheme_id) !== String(eligibilityScheme.id || eligibilityScheme.scheme_id));
                    const alternatives = rankExpansionAlternatives(question, alternativePool, eligibilityEntities);
                    if (alternatives.length) {
                        const altLines = alternatives.map((entry, i) => {
                            const name = entry.raw.name || entry.raw.name_hi || entry.raw.scheme_name || entry.raw.id;
                            const reasons = entry.reasons || [];
                            return `${i + 1}. **${name}**${reasons.length ? ` — ${reasons.join(', ')}` : ''}`;
                        }).join('\n');
                        const altText = lang === 'hi'
                            ? `\n\n### 🔎 विस्तार/मौजूदा इकाई के लिए आगे जाँचने योग्य वित्तीय विकल्प\n${altLines}\n\n**ध्यान दें:** इन विकल्पों में से कुछ आंशिक/विशिष्ट सहायता दे सकते हैं; ₹${eligibilityEntities.amount != null ? eligibilityEntities.amount : '—'} लाख की पूरी expansion funding को कोई योजना स्वतः मंजूर करती है, ऐसा नहीं माना जाना चाहिए। संबंधित योजना की पात्रता और बैंक/विभागीय स्वीकृति अलग से जाँची जाएगी।`
                            : `\n\n### 🔎 Financial options to check for an existing/expansion case\n${altLines}\n\n**Note:** Some options may provide only partial or specific support; no scheme is being represented as automatic approval of the full expansion funding. Eligibility and final bank/department approval must be checked separately.`;
                        eligResult.reply += altText;
                        eligResult.alternativeSchemes = alternatives.map(entry => ({ id: entry.raw.id || entry.raw.scheme_id, name: entry.raw.name || entry.raw.name_hi || entry.raw.scheme_name, reasons: entry.reasons }));
                    }
                }
                eligResult.updatedContext = {
                    ...updatedContext,
                    activeEntity: { type: eligibilityScheme.record_type === 'Service' ? 'service' : 'scheme', id: eligibilityScheme.scheme_id || eligibilityScheme.id },
                    activeEntities: null
                };
                return eligResult;
            } else {
                return {
                    reply: lang === 'hi' ? 'आप किस योजना के लिए पात्रता जांचना चाहते हैं? कृपया योजना का नाम बताएं।' : 'For which scheme would you like to check the eligibility? Please specify the scheme name.',
                    mode: 'clarification_needed'
                };
            }
        }

        case 'MSME_CLASSIFICATION': {
            const msmeResult = await handleMsmeClassification(nluResult, lang);
            const classificationService = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === 'MSME-CLASSIFICATION-001');
            if (classificationService) msmeResult.service = classificationService;
            msmeResult.scheme = classificationService || msmeResult.scheme;
            msmeResult.updatedContext = updatedContext;
            return msmeResult;
        }

        case 'RECOMMEND_SCHEME': {
            const recommendation = await handleRecommendation(nluResult, lang, context);
            if (recommendation) {
                recommendation.updatedContext = { ...updatedContext, ...(recommendation.updatedContext || {}) };
                return recommendation;
            }
            break;
        }

        case 'LIST_ALL': {
            const schemeList = context.schemes
                .filter(s => s && !s._isService)
                .map(s => ({
                    id: s.id || s.scheme_id || 'N/A',
                    name: s.name || s.scheme_name || s.short_name,
                    category: s.category || 'General'
                }));

            return {
                component: 'SchemeCardList',
                title: lang === 'hi' ? 'सभी उपलब्ध योजनाएं:' : 'All Available Schemes:',
                schemes: schemeList,
                mode: 'list_all',
                score: 100
            };
        }
    }

    // Before the strict low-confidence boundary, give the active canonical
    // entity one final chance to handle a generic calculation continuation.
    // This is deliberately schema-driven and applies to every scheme/service.
    if (context.context?.activeEntity?.id && !explicitEntitySwitch) {
        const activeId = String(context.context.activeEntity.id);
        const activeRecord = allRecordsForResolution.find(r => String(r.id || r.scheme_id) === activeId);
        const amountOrContinuation = Boolean(
            nluResult.entities?.amount != null ||
            nluResult.entities?.project_cost != null ||
            /(?:project\s*cost|project\s*amount|investment|budget|cost|subsidy|grant|assistance|loan|calculate|calculation|kitna|kitni|paisa|contribution)\b|प्रोजेक्ट|लागत|निवेश|बजट|सब्सिडी|अनुदान|सहायता|लोन|गणना|कितना|कितनी|पैसा|योगदान/i.test(String(question || ''))
        );
        if (activeRecord && amountOrContinuation) {
            nluResult.entities = {
                ...(nluResult.entities || {}),
                entity_id: activeId,
                scheme_id: activeId,
                scheme_name: activeRecord.name,
                record_type: activeRecord.record_type === 'Service' || activeRecord._isService ? 'service' : 'scheme',
                contextInherited: true,
                entityResolutionSource: 'active_context_final'
            };
            nluResult.intent = activeRecord.calculation ? 'CALCULATE' : 'INFO_GET';
            context.activeScheme = activeRecord.record_type === 'Service' || activeRecord._isService ? null : activeRecord;
        }
    }

    // Strict data-authority boundary. A low-confidence question that has no
    // scheme/service, purpose, sector, amount or recommendation cue must not
    // fall through to generic recommendation text. Facts are answered only
    // from schemes.json/services.json; otherwise we ask the user to clarify.
    if (nluResult.intent === 'LOW_CONFIDENCE_CATEGORY_QUERY') {
        return {
            reply: lang === 'hi'
                ? 'मैं केवल वर्तमान schemes.json और services.json में उपलब्ध जानकारी के आधार पर जवाब देता हूँ। कृपया योजना/सेवा का नाम, अपना उद्देश्य या व्यवसाय का प्रकार बताइए।'
                : 'I answer only from the current schemes.json and services.json data. Please provide the scheme/service name, your goal, or your business type.',
            mode: 'clarification_needed',
            score: 70,
            updatedContext
        };
    }

    // Final understanding-identity lock: when the deterministic understanding
    // layer has identified a concrete non-concept JSON record from identity
    // evidence in the current question, restore that record immediately before
    // dispatch. This prevents a generic concept term (for example `special`,
    // `margin money`, or `benefit`) from hijacking an explicit scheme such as
    // an OBC-targeted scheme or CM-YUVA. No scheme names/IDs are hardcoded.
    if (understandingIdentityEvidence && understandingSpecificRecord?.service_subtype !== 'concept_definition') {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: understandingSpecificRecord.id || understandingSpecificRecord.scheme_id,
            scheme_id: understandingSpecificRecord.id || understandingSpecificRecord.scheme_id,
            scheme_name: understandingSpecificRecord.name,
            record_type: understandingSpecificRecord.record_type || (understandingSpecificRecord._isService ? 'Service' : 'Scheme'),
            entityResolutionSource: 'understanding_registry'
        };
        if (nluResult.intent === 'DEFINE_CONCEPT') nluResult.intent = 'INFO_GET';
    }

    // ============================================================
    // 🔥 STEP 5: Handle Profile-Only Updates
    // ============================================================
    const isProfileOnlyQuery = nluResult.entities.user_name_to_set || nluResult.entities.user_district_to_set || nluResult.entities.explicit_age != null || nluResult.entities.user_category;
    const hasOtherIntent = nluResult.intent !== 'UNKNOWN' && nluResult.intent !== 'RECOMMEND_SCHEME' && nluResult.intent !== 'PROFILE_UPDATE';

    if (nluResult.intent === 'PROFILE_UPDATE' && isProfileOnlyQuery && !hasOtherIntent && !followUpResult) {
        const ackReply = lang === 'hi' ? 'नमस्ते! आपका विवरण दर्ज कर लिया गया है। बताइए मैं आपकी क्या मदद कर सकता हूँ?' : 'Hello! Your details have been saved. How can I help you?';
        return { reply: ackReply, mode: 'profile_ack', updatedContext };
    }

    const pronounOnlyQuery = /^\s*(?:isme|ismein|iska|is ka|iske|iske liye|usme|usmein|uska|this|that|therein|is it|iska kya)\s*[?!.]?\s*$/i.test(String(question || '').trim());
    if (pronounOnlyQuery && !context.context?.activeEntity?.id && !nluResult.entities?.entity_id && !nluResult.entities?.scheme_name) {
        return {
            reply: lang === 'hi' ? 'कृपया बताइए कि आप किस योजना या सेवा की बात कर रहे हैं।' : 'Please tell me which scheme or service you mean so I can answer that follow-up.',
            mode: 'clarification_needed',
            score: 80,
            updatedContext
        };
    }

    // Last resort search
    const lastResortScheme = searchScheme(question, context.allSchemes);
    if (lastResortScheme) {
        const result = lastResortScheme._isService
            ? buildDetailedServiceResponse(lastResortScheme, lang)
            : buildDetailedSchemeResponse(lastResortScheme, lang);
        result.updatedContext = { ...updatedContext,
            activeEntity: {
                type: lastResortScheme._isService ? 'service' : 'scheme',
                id: lastResortScheme._raw ? lastResortScheme._raw.id : (lastResortScheme.id || lastResortScheme.scheme_id)
            }
        };
        return result;
    }

    // --- Fallback Handlers ---
    const fallbackHandlers = [
        Promise.resolve(handleChitChat(question, lang, context.userName)),
        handleRecommendation(nluResult, lang, context),
    ];

    const results = await Promise.all(fallbackHandlers.map(p => p.catch(e => {
        console.error("A handler failed:", e);
        return null;
    })));

    const validResults = results
        .filter(r => r && r.reply && (r.score || 0) > 0)
        .sort((a, b) => b.score - a.score);

    if (validResults.length > 0) {
        const bestResult = validResults[0];
        return { ...bestResult, updatedContext: { ...updatedContext, ...(bestResult.updatedContext || {}) } };
    }

    // Final fallback: scheme search
    const finalScheme = searchScheme(question, context.allSchemes);
    if (finalScheme) {
        const result = finalScheme._isService
            ? buildDetailedServiceResponse(finalScheme, lang)
            : buildDetailedSchemeResponse(finalScheme, lang);
        result.updatedContext = { ...updatedContext,
            activeEntity: { 
                type: finalScheme._isService ? 'service' : 'scheme', 
                id: finalScheme._raw ? finalScheme._raw.id : (finalScheme.id || finalScheme.scheme_id) 
            }
        };
        return result;
    }

    return {
        reply: lang === 'hi' ? 'मुझे आपका सवाल समझ नहीं आया। क्या आप इसे दूसरे तरीके से पूछ सकते हैं?' : "I didn't understand your question. Could you please ask it in a different way?",
        mode: 'fallback',
        score: 0,
        updatedContext
    };
}

// ============================================================
// 🚀 MASTER 4-LAYER INTEGRATION PIPELINE (Layer 1 → 2 → 3 → 4)
// ============================================================
function normalizeClarificationQuestionKey(value) {
    return String(value || '')
        .toLowerCase()
        .normalize('NFKC')
        .replace(/[“”‘’]/g, '')
        .replace(/[?!.:,;]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function applyClarificationResumeLock(question, context) {
    const lock = context?.context?.clarificationResumeLock;
    if (!lock?.schemeId || !lock?.questionKey || !lock?.createdFrom) return null;
    if (normalizeClarificationQuestionKey(question) !== String(lock.questionKey)) return null;
    const all = context.allSchemes || [...(context.schemes || []), ...(context.services || [])];
    const record = all.find(r => String(r.id || r.scheme_id) === String(lock.schemeId));
    if (!record) return null;

    const active = {
        type: record._isService || record.record_type === 'Service' ? 'service' : 'scheme',
        id: record.id || record.scheme_id
    };
    context.context = {
        ...(context.context || {}),
        activeEntity: active,
        pendingClarification: null,
        clarificationResumeLock: null
    };
    context.activeScheme = active.type === 'scheme' ? record : null;
    return String(record.name || record.scheme_name || '').trim();
}


const BROAD_FAMILY_TOKENS = new Set([
    'odop','mukhyamantri','bunkar','weaver','handloom','powerloom','award','awards','training','export','scheme',
    'state','पुरस्कार','प्रशिक्षण','निर्यात','बुनकर','हथकरघा','पावरलूम','ओडीओपी','मुख्यमंत्री'
]);

const FAMILY_STOPWORDS = new Set([
    'scheme','schemes','yojana','yojnaye','yojnayen','policy','policies','programme','program','service','services',
    'loan','loans','credit','finance','financing','funding','subsidy','grant','grants','benefit','benefits',
    'project','projects','cost','investment','amount','money','paisa','paise','business','support','help',
    'calculate','calculation','compute','kitna','kitni','kitne','how','what','which','where','when','why','who',
    'me','mein','in','on','for','to','from','of','and','aur','ya','ka','ke','ki','hai','he','h','kya','mujhe','mujhko',
    'chahiye','batao','bataiye','please','pls','tell','give','mere','liye','the','a','an','is','are',
    'है','हैं','में','मे','की','के','का','और','या','क्या','कौन','कौन-सी','कौनसी','लिए','चाहिए','बताइए','बताओ',
    'लोन','ऋण','वित्त','फंडिंग','सब्सिडी','अनुदान','लाभ','सहायता','परियोजना','लागत','निवेश','राशि','पैसा',
    // Numeric/unit tokens must never create a semantic family by themselves.
    'lakh','lac','crore','lakhs','crores','लाख','करोड़','करोड़','करोड़ों','लाखों'
]);

function recordIdentityFields(record) {
    return [
        record?.id, record?.scheme_id, record?.short_name, record?.name, record?.name_hi,
        ...(Array.isArray(record?.aliases) ? record.aliases : []),
        ...(Array.isArray(record?.synonyms) ? record.synonyms : []),
        ...(Array.isArray(record?.typo_variants) ? record.typo_variants : []),
        ...(Array.isArray(record?.colloquial_searches) ? record.colloquial_searches : []),
        ...(Array.isArray(record?.hinglish_queries) ? record.hinglish_queries : [])
    ].filter(Boolean).map(v => normalizeFamilyVariants(normalizeSemanticInput(v)));
}

function canonicalIdentityMentioned(question, record) {
    const q = normalizeFamilyVariants(normalizeSemanticInput(question));
    return recordIdentityFields(record).some(alias => {
        if (!alias || alias.length < 3 || FAMILY_STOPWORDS.has(alias)) return false;
        const tokens = alias.split(/\s+/).filter(Boolean).filter(t => !FAMILY_STOPWORDS.has(t));
        if (!tokens.length) return false;
        // A bare broad-family marker is not an exact scheme identity. This prevents
        // natural queries such as "bunkar ke liye scheme" or "state award" from
        // being silently pinned to whichever record happens to contain that phrase.
        if (tokens.length === 1 && BROAD_FAMILY_TOKENS.has(tokens[0])) return false;
        return q.includes(alias) || (tokens.length >= 2 && tokens.every(t => q.includes(t)));
    });
}

function registryFamilyCandidates(question, records) {
    const q = normalizeFamilyVariants(normalizeSemanticInput(question));
    if (!q) return null;
    const qTokens = q.split(/\s+/).filter(Boolean);
    const tokenIndex = new Map();
    for (const record of records || []) {
        const rid = String(record?.id || record?.scheme_id || '');
        if (!rid) continue;
        const tokens = new Set();
        for (const alias of recordIdentityFields(record)) {
            for (const token of alias.split(/\s+/).filter(Boolean)) {
                if (token.length < 4 || FAMILY_STOPWORDS.has(token)) continue;
                tokens.add(token);
            }
        }
        // Registry-backed Hindi identity names may carry the same family in Devanagari
        // even when the English/display name uses a different spelling or acronym.
        // Map only the shared family identity marker; never assign a scheme ID here.
        const identityCorpus = [...recordIdentityFields(record)].join(' ');
        if (/मुख्यमंत्री/.test(identityCorpus)) tokens.add('mukhyamantri');
        // Canonical family markers for natural Hindi/Hinglish family words that
        // may not occur in every individual display name. These markers are
        // derived from the registry corpus; they never assign a scheme ID.
        if (/(?:handloom|powerloom|weaver|bunkar|हथकरघा|पावरलूम|बुनकर)/i.test(identityCorpus)) tokens.add('handloom_powerloom');
        if (/(?:award|awards|पुरस्कार)/i.test(identityCorpus)) tokens.add('award');
        if (/(?:export|निर्यात)/i.test(identityCorpus)) tokens.add('export');
        if (/(?:training|toolkit|प्रशिक्षण|टूलकिट)/i.test(identityCorpus)) tokens.add('training');
        for (const token of tokens) {
            if (!tokenIndex.has(token)) tokenIndex.set(token, []);
            tokenIndex.get(token).push(record);
        }
    }

    const sharedHits = [];
    for (const token of qTokens) {
        const matches = tokenIndex.get(token) || [];
        const unique = [...new Map(matches.map(r => [String(r.id || r.scheme_id), r])).values()];
        if (unique.length > 1 && unique.length <= 12) sharedHits.push({ token, records: unique });
    }
    if (!sharedHits.length) return null;

    // Prefer the strongest shared token(s): one that maps to the fewest records,
    // while still being genuinely shared. This keeps broad tokens from creating
    // noisy candidate sets and needs no scheme-specific vocabulary.
    sharedHits.sort((a, b) => a.records.length - b.records.length || b.token.length - a.token.length);
    const seed = sharedHits[0];
    const ids = new Set(seed.records.map(r => String(r.id || r.scheme_id)));
    for (const hit of sharedHits.slice(1, 4)) {
        const overlap = hit.records.filter(r => ids.has(String(r.id || r.scheme_id)));
        if (overlap.length >= 2) overlap.forEach(r => ids.add(String(r.id || r.scheme_id)));
    }
    const candidates = records.filter(r => ids.has(String(r.id || r.scheme_id)) && !(r?._isService || r?.record_type === 'Service'));
    return candidates.length > 1 ? { tokens: sharedHits.slice(0, 4).map(x => x.token), candidates } : null;
}

function applyRegistryFamilySafety(question, nluResult, context, updatedContext, lang) {
    const records = context.allSchemes || [];
    if (!records.length) return null;
    const q = String(question || '');
    const comparisonLike = /\b(?:vs|v\/s|versus|compare|comparison|difference|fark|better)\b|तुलना|अंतर|फर्क|बनाम/i.test(q);
    if (comparisonLike) return null;

    const allExplicit = records.filter(r => canonicalIdentityMentioned(q, r) && !(r?._isService || r?.record_type === 'Service'));
    // A unique concrete identity on the current turn always wins.
    if (allExplicit.length === 1) return null;

    // The semantic parser may already have resolved an exact canonical entity
    // (for example a distinctive solar scheme) or produced a purpose-aware
    // ambiguous candidate set with a recommended record (for example a
    // financial Mukhyamantri query). The family safety guard must never erase
    // that stronger, registry-derived result in favor of a broader family pool.
    if (nluResult?.entities?.entity_id) return null;
    if (nluResult?.intent === 'AMBIGUOUS_SCHEME_MATCH' && nluResult?.entities?.ambiguous_recommended_id && Array.isArray(nluResult?.entities?.ambiguous_candidate_records) && nluResult.entities.ambiguous_candidate_records.length > 1) {
        const rankedCandidates = nluResult.entities.ambiguous_candidate_records
            .slice(0, 6)
            .map(c => ({
                id: c.id || c.scheme_id,
                name: c.name || c.name_hi || c.scheme_name || c.title,
                type: c.type || 'scheme'
            }))
            .filter(c => c.id && c.name);
        if (rankedCandidates.length > 1) {
            const recommendedId = String(nluResult.entities.ambiguous_recommended_id);
            const candidates = rankedCandidates.map(c => ({
                ...c,
                ...(String(c.id) === recommendedId ? { recommended: true } : {})
            }));
            return {
                reply: lang === 'hi'
                    ? `कृपया सही योजना चुनें। आपके बताए उद्देश्य के आधार पर **${candidates.find(c => c.recommended)?.name || candidates[0].name}** सबसे प्रासंगिक दिख रही है।`
                    : `Please choose the relevant scheme. Based on your stated purpose, **${candidates.find(c => c.recommended)?.name || candidates[0].name}** appears most relevant.`,
                mode: 'clarification_needed',
                intent: 'AMBIGUOUS_SCHEME_MATCH',
                candidates,
                clarificationType: 'entity_selection',
                ambiguousSelection: true,
                score: 96,
                updatedContext: { ...(updatedContext || {}), pendingClarification: {
                    kind: 'entity_selection',
                    candidates,
                    createdFrom: q.trim(),
                    intentHint: String(nluResult.intent || 'AMBIGUOUS_SCHEME_MATCH'),
                    recommendedId
                }}
            };
        }
    }

    const family = registryFamilyCandidates(q, records);
    if (!family || family.candidates.length <= 1) return null;

    const activeId = context.context?.activeEntity?.id ? String(context.context.activeEntity.id) : null;
    const activeRecord = activeId ? records.find(r => String(r.id || r.scheme_id) === activeId) : null;
    const activeIsCandidate = Boolean(activeRecord && family.candidates.some(r => String(r.id || r.scheme_id) === activeId));

    // A current explicit identity outside the family is authoritative; do not
    // let generic shared-token matching override it.
    if (allExplicit.length >= 1) return null;

    const candidates = family.candidates.slice(0, getSearchConfig().clarificationCandidateLimit).map(r => ({
        id: r.id || r.scheme_id,
        name: r.name || r.name_hi || r.short_name,
        type: r.record_type === 'Service' || r._isService ? 'service' : 'scheme'
    }));

    if (activeIsCandidate) {
        nluResult.entities = {
            ...(nluResult.entities || {}),
            entity_id: activeRecord.id || activeRecord.scheme_id,
            scheme_id: activeRecord.id || activeRecord.scheme_id,
            scheme_name: activeRecord.name,
            record_type: activeRecord.record_type || 'Scheme',
            contextInherited: true,
            entityResolutionSource: 'active_family_context'
        };
        context.activeScheme = activeRecord;
        return null;
    }

    return {
        reply: lang === 'hi'
            ? `कृपया सही योजना चुनें। आपके प्रश्न में साझा योजना-विषय ${family.tokens.map(t => `**${t}**`).join(', ')} से कई सत्यापित योजनाएँ मेल खाती हैं।`
            : `Please choose the relevant scheme. Your question matches multiple verified schemes through the shared topic ${family.tokens.join(', ')}.`,
        mode: 'clarification_needed',
        intent: 'AMBIGUOUS_SCHEME_MATCH',
        candidates,
        score: 96,
        understanding: context.context?.questionUnderstanding || null,
        updatedContext: { ...(updatedContext || {}), pendingClarification: { kind: 'entity_selection', candidates, createdFrom: q.trim() } }
    };
}

function detectLanguagePreferenceRequest(value='') {
    const q = String(value || '').normalize('NFKC').trim().toLowerCase();
    if (!q) return null;
    const courtesy = '(?:bhai|ji|sir|please|pls)?';
    const hi = /^(?:please|pls)?\s*(?:hindi|हिंदी)(?:\s+(?:me|mein|में))?(?:\s+(?:batao|bataiye|samjhao|samjhaiye|explain|बताओ|बताइए|समझाओ|समझाइए))?\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q)
        || /^(?:please|pls)?\s*(?:samjhaiye|samjhao|batao|bataiye|explain)\s+(?:hindi|हिंदी)(?:\s+(?:me|mein|में))?\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q);
    if (hi) return 'hi';
    const en = /^(?:please|pls)?\s*(?:english|in\s+english|english\s+(?:me|mein))(?:\s+(?:batao|bataiye|samjhao|samjhaiye|explain))?\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q)
        || /^(?:please|pls)?\s*(?:explain|tell|describe)\s+(?:it\s+)?in\s+english\s*(?:bhai|ji|sir|please|pls)?\s*$/i.test(q);
    if (en) return 'en';
    return null;
}

function isLanguagePreferenceQuery(value='') {
    return Boolean(detectLanguagePreferenceRequest(value));
}

async function mainHandler(question, lang = 'hi', context = {}) {
    if (!context.schemes || !context.services) {
        const [schemes, services] = await Promise.all([
            getSchemes(),
            getServices()
        ]);
        context.schemes = schemes;
        context.services = services;
        context.allSchemes = [...schemes, ...services];
    }

    // DIC/district-office queries are deterministic directory lookups and must
    // be handled before the general knowledge-boundary gate. This prevents a
    // natural-language query such as `Varanasi ka DIC address?` from being
    // mistaken for an unsupported generic knowledge question.
    // District + application/location requests are action-oriented directory
    // queries. Resolve them before generic scheme-family ambiguity so
    // `Varanasi me ODOP ke liye kahan apply karu?` does not become a scheme picker.
    if (isDistrictApplicationQuery(question, context.services || [])) {
        const districtApplication = handleDistrictApplicationQuery(question, { ...context, services: context.services || [] }, lang);
        if (districtApplication) return { ...districtApplication, updatedContext: { ...(districtApplication.updatedContext || {}), ...(context.context || {}) } };
    }

    const officialResourceResult = handleOfficialResourceQuery(question, context.services || [], lang);
    if (officialResourceResult) {
        return { ...officialResourceResult, updatedContext: { ...(officialResourceResult.updatedContext || {}), ...(context.context || {}) } };
    }

    const officialDirectoryResult = handleOfficialDepartmentQuery(question, context.services || [], lang);
    if (officialDirectoryResult) {
        return { ...officialDirectoryResult, updatedContext: { ...(officialDirectoryResult.updatedContext || {}), ...(context.context || {}) } };
    }

    const directDicQuery = /\b(?:dic|district\s+industr(?:ies|y)\s+(?:centre|center|office)|jila\s+udyog\s+kendra)\b|जिला\s*उद्योग\s*(?:केंद्र|कार्यालय|ऑफिस)/i.test(String(question || ''));
    if (directDicQuery) {
        const dicResult = handleDicQuery(question, { ...(context.context || {}), services: context.services || [] }, lang);
        return { ...dicResult, updatedContext: { ...(dicResult.updatedContext || {}), ...(context.context || {}) } };
    }

    // District-specific ODOP product lookup is deterministic and grounded in the current official ODOP district list.
    // It requires an explicit district + ODOP/product cue so generic `ODOP kya hai?` remains eligible for scheme/definition routing.
    if (isOdopDistrictProductQuery(question, context.services || [])) {
        const odopResult = handleOdopDistrictProductQuery(question, { ...(context.context || {}), services: context.services || [] }, lang);
        return { ...odopResult, updatedContext: { ...(odopResult.updatedContext || {}), ...(context.context || {}) } };
    }

    // MSME classification is a standalone factual utility, not a scheme lookup.
    // Route it before the general knowledge-boundary / scheme scoring layers so
    // questions like “100 crore turnover kis category me?” cannot be hijacked by
    // Udyam Registration or an unrelated turnover-based scheme.
    let preliminaryMsme = parseQuery(
        question,
        context.allSchemes || [...context.schemes, ...context.services],
        {},
        context.context || {}
    );
    // Continue MSME classification context when the user supplies a second
    // figure on a follow-up turn, e.g. `Investment 30 crore` after a turnover
    // question. The previous deterministic values are retained and only the
    // explicitly changed field is updated.
    const activeMsme = String(context.context?.activeEntity?.id || '') === 'MSME-CLASSIFICATION-001';
    if (activeMsme) {
        const qLower = String(question || '').toLowerCase();
        const looksLikeMsmeFollowUp = /(?:investment|invested|निवेश|turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व)/i.test(qLower) && /(?:\d|₹|rs\.?|inr|crore|cr|करोड़|lakh|lac|लाख)/i.test(qLower);
        if (looksLikeMsmeFollowUp) {
            const prior = context.context?.msmeClassificationInputs || {};
            const amounts = (preliminaryMsme?.entities || {});
            const mergedTurnover = amounts.turnover_crore != null ? amounts.turnover_crore : (prior.turnover_crore ?? null);
            const mergedInvestment = amounts.investment_crore != null ? amounts.investment_crore : (prior.investment_crore ?? null);
            // Always merge prior classification inputs when the active entity is
            // the MSME classification service. A follow-up may itself already be
            // recognized as MSME_CLASSIFICATION (e.g. "30 crore investment"), so
            // gating this merge on a *non*-classification preliminary parse would
            // lose the previous turnover value.
            preliminaryMsme = {
                query: question, originalQuestion: question, intent: 'MSME_CLASSIFICATION', confidence: 0.99, mode: 'msme_classification', source: 'deterministic',
                entities: {
                    turnover_crore: mergedTurnover,
                    investment_crore: mergedInvestment,
                    msme_classification: true, entity_id: 'MSME-CLASSIFICATION-001', scheme_name: 'MSME Classification', record_type: 'service'
                }
            };
            // Read a number from an investment follow-up and assign it to the
            // explicitly named field. This overrides only the investment value,
            // preserving the prior turnover value.
            const m = qLower.match(/(?:investment|invested|निवेश)[^0-9]{0,12}(?:₹|rs\.?|inr)?\s*(\d+(?:[.,]\d+)?)\s*(crore|cr|करोड़|lakh|lac|लाख)?/i);
            if (m) {
                const n = Number(String(m[1]).replace(/,/g,''));
                const u = String(m[2] || '').toLowerCase();
                const v = /lakh|lac|लाख/i.test(u) ? n / 100 : n;
                preliminaryMsme.entities.investment_crore = v;
            }
            const t = qLower.match(/(?:turnover|sales|revenue|टर्नओवर|कारोबार|बिक्री|राजस्व)[^0-9]{0,12}(?:₹|rs\.?|inr)?\s*(\d+(?:[.,]\d+)?)\s*(crore|cr|करोड़|lakh|lac|लाख)?/i);
            if (t) {
                const n = Number(String(t[1]).replace(/,/g,''));
                const u = String(t[2] || '').toLowerCase();
                const v = /lakh|lac|लाख/i.test(u) ? n / 100 : n;
                preliminaryMsme.entities.turnover_crore = v;
            }
        }
    }
    if (preliminaryMsme?.intent === 'MSME_CLASSIFICATION') {
        preliminaryMsme.originalQuestion = question;
        const msmeResult = await handleMsmeClassification(preliminaryMsme, lang);
        const classificationService = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === 'MSME-CLASSIFICATION-001');
        if (classificationService) {
            msmeResult.service = classificationService;
            msmeResult.scheme = classificationService;
        }
        msmeResult.updatedContext = { ...(context.context || {}), activeEntity: classificationService ? { type: 'service', id: classificationService.id } : undefined, msmeClassificationInputs: { turnover_crore: preliminaryMsme.entities?.turnover_crore ?? null, investment_crore: preliminaryMsme.entities?.investment_crore ?? null } };
        return msmeResult;
    }

    // A clarification selection is an explicit user choice. If the same
    // original question is immediately repeated in the same conversation,
    // resume against that selected canonical record instead of re-running a
    // broad family resolver that could choose a different scheme.
    // A language-only request is a presentation/context request, not a new
    // factual query. Keep the active canonical entity and render its existing
    // deterministic record in the requested language rather than falling through
    // to the knowledge-boundary abstention. This is generic and registry-driven.
    // Multi-side comparison selections (for example `3,2`) are deterministic
    // continuations of a previously displayed candidate picker. Resolve them
    // BEFORE the normal understanding/parser layers can reinterpret the numeric
    // text as a new standalone question. This is especially important for cases
    // where both comparison sides are ambiguous (`ODOP vs MDA`).
    const requestedLanguage = detectLanguagePreferenceRequest(question);
    const pendingComparisonSelection = context.context?.pendingClarification;
    if (pendingComparisonSelection?.kind === 'comparison_multi_selection'
        && Array.isArray(pendingComparisonSelection.groups)
        && pendingComparisonSelection.groups.length > 1
        && /^\s*\d+(?:[\s,.-]+\d+)+\s*$/.test(String(question || ''))) {
        const rawSel = String(question || '').trim();
        const pickedIndexes = rawSel.split(/[\s,.-]+/).filter(Boolean).map(x => Number(x) - 1);
        if (pickedIndexes.length === pendingComparisonSelection.groups.length
            && pickedIndexes.every(Number.isInteger)) {
            const all = context.allSchemes || [...(context.schemes || []), ...(context.services || [])];
            const selected = [];
            for (let gi = 0; gi < pendingComparisonSelection.groups.length; gi++) {
                const cand = pendingComparisonSelection.groups[gi]?.candidates?.[pickedIndexes[gi]];
                const rec = cand?.id
                    ? all.find(r => String(r.id || r.scheme_id) === String(cand.id))
                    : null;
                if (!rec) { selected.length = 0; break; }
                selected.push(rec);
            }
            if (selected.length === pendingComparisonSelection.groups.length) {
                const fixed = Array.isArray(pendingComparisonSelection.fixedEntities)
                    ? pendingComparisonSelection.fixedEntities : [];
                const fixedRecords = fixed
                    .map(f => all.find(r => String(r.id || r.scheme_id) === String(f.id)))
                    .filter(Boolean);
                const rawCompareRecords = [...selected, ...fixedRecords];
                const compareRecords = rawCompareRecords
                    .filter((r, i, arr) => arr.findIndex(x => String(x.id || x.scheme_id) === String(r.id || r.scheme_id)) === i)
                    .slice(0, 3);
                // The same canonical record cannot be compared with itself.
                // This can happen when one record legitimately belongs to both
                // ambiguity families (e.g. an ODOP+MDA-named scheme). Keep the
                // user in the picker instead of falling through and treating `3,2`
                // as a brand-new numeric query.
                if (rawCompareRecords.length >= 2 && compareRecords.length < 2 && selected.length >= 2) {
                    return {
                        reply: 'Please choose two different schemes—one for each side of the comparison.',
                        mode: 'clarification_needed',
                        comparisonAmbiguity: true,
                        comparisonMultiAmbiguity: true,
                        comparisonGroups: pendingComparisonSelection.groups,
                        comparisonFixedEntities: fixed,
                        score: 95,
                        updatedContext: {
                            ...(context.context || {}),
                            pendingClarification: pendingComparisonSelection
                        }
                    };
                }
                if (compareRecords.length >= 2) {
                    const entities = {
                        compare_entities: compareRecords.map(r => ({
                            id: r.id || r.scheme_id,
                            name: r.name,
                            type: r.record_type || 'scheme'
                        })),
                        scheme1: compareRecords[0].name,
                        scheme2: compareRecords[1].name
                    };
                    const comparisonResult = await handleComparison(
                        { intent: 'COMPARE_SCHEMES', entities, originalQuestion: String(question || '') },
                        requestedLanguage || lang || 'hi',
                        { ...context, allSchemes: all }
                    );
                    if (comparisonResult) {
                        return {
                            ...comparisonResult,
                            updatedContext: {
                                ...(context.context || {}),
                                ...(comparisonResult.updatedContext || {}),
                                activeEntity: null,
                                activeEntities: compareRecords.map(r => ({
                                    type: r.record_type === 'Service' || r._isService ? 'service' : 'scheme',
                                    id: r.id || r.scheme_id
                                })),
                                pendingClarification: null,
                                recommendationCandidates: null,
                                recommendationEntities: null,
                                calculationInputs: null
                            }
                        };
                    }
                }
            }
        }
    }

    if (requestedLanguage) {
        const pending = context.context?.pendingClarification || context.context?.lastClarification;
        // A language-only request immediately after an ambiguity clarification
        // is a presentation change, not a brand-new factual query. Preserve the
        // pending choice and simply re-render the same verified candidates in Hindi.
        // Some older runtime paths retain the ambiguity only indirectly (for example
        // through the prior questionUnderstanding and recommended active entity), so
        // reconstruct the same family candidates from that prior question when the
        // explicit pending payload is unavailable.
        const priorQuestion = String(context.context?.questionUnderstanding?.question || '').trim();
        let pendingForDisplay = pending;
        if (!pendingForDisplay?.candidates?.length && priorQuestion && priorQuestion !== String(question || '').trim()) {
            const priorFamily = registryFamilyCandidates(priorQuestion, context.allSchemes || []);
            if (priorFamily?.candidates?.length > 1) {
                pendingForDisplay = {
                    kind: 'entity_selection',
                    candidates: priorFamily.candidates.slice(0, getSearchConfig().clarificationCandidateLimit).map(r => ({
                        id: r.id || r.scheme_id,
                        name: r.name || r.name_hi || r.short_name,
                        type: r.record_type === 'Service' || r._isService ? 'service' : 'scheme'
                    })),
                    createdFrom: priorQuestion
                };
            }
        }
        if (pendingForDisplay?.candidates?.length) {
            const candidates = pendingForDisplay.candidates.map(c => ({
                id: c.id,
                name: c.name,
                type: c.type || 'scheme'
            }));
            const comparison = pendingForDisplay.kind === 'comparison_selection' || context.context?.comparisonAmbiguity;
            const reply = comparison
                ? 'ज़रूर। तुलना के लिए कृपया नीचे दिए गए विकल्पों में से सही योजना चुनें।'
                : 'ज़रूर। कृपया नीचे दी गई योजनाओं में से सही योजना चुनें।';
            return {
                reply,
                mode: 'clarification_needed',
                intent: pendingForDisplay.intent || 'AMBIGUOUS_SCHEME_MATCH',
                candidates,
                score: 95,
                updatedContext: {
                    ...(context.context || {}),
                    preferredLanguage: requestedLanguage,
                    pendingClarification: pendingForDisplay
                }
            };
        }

        const activeId = context.context?.activeEntity?.id;
        const activeRecord = activeId != null
            ? (context.allSchemes || [...context.schemes, ...context.services]).find(r => String(r.id || r.scheme_id) === String(activeId))
            : null;
        if (activeRecord) {
            const isService = activeRecord._isService || activeRecord.record_type === 'Service';
            const result = isService
                ? buildDetailedServiceResponse(activeRecord, requestedLanguage)
                : buildDetailedSchemeResponse(activeRecord, requestedLanguage);
            result.mode = result.mode || 'info';
            result.updatedContext = {
                ...(context.context || {}),
                preferredLanguage: requestedLanguage,
                activeEntity: { type: isService ? 'service' : 'scheme', id: activeRecord.id || activeRecord.scheme_id }
            };
            return result;
        }
        return {
            reply: requestedLanguage === 'hi' ? 'ज़रूर। मैं आगे से आपके सवालों का जवाब हिंदी में दूँगा। कृपया अपना सवाल बताइए।' : 'Sure. I will answer your questions in English. Please tell me your question.',
            mode: 'language_preference',
            score: 85,
            updatedContext: { ...(context.context || {}), preferredLanguage: requestedLanguage }
        };
    }

    const lockedSchemeName = applyClarificationResumeLock(question, context);

    // When an earlier calculation is incomplete, a short follow-up may contain
    // only one or more declared input values (for example `urban general`).
    // Prefix the active canonical scheme name before semantic parsing so broad
    // registry-family matching cannot reinterpret those values as a new scheme
    // selection. The trigger is entirely schema-driven via calculation inputs.
    let calculationResumeSchemeName = null;
    if (!lockedSchemeName) {
        const activeCalculationId = context.context?.activeEntity?.id || context.context?.calculationInputs?.entity_id || context.context?.calculationInputs?.scheme_id;
        const activeCalculationRecord = activeCalculationId
            ? (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === String(activeCalculationId))
            : null;
        if (activeCalculationRecord?.calculation && hasActiveCalculationInputMention(question, activeCalculationRecord)) {
            calculationResumeSchemeName = String(activeCalculationRecord.name || activeCalculationRecord.name_hi || '').trim() || null;
        }
    }
    const resumeSchemeName = lockedSchemeName || calculationResumeSchemeName;
    const effectiveQuestion = resumeSchemeName
        ? `${resumeSchemeName}: ${String(question || '').trim()}`.trim()
        : question;

    // ----------------------------------------------------
    // LAYER 1: Understanding AI (Llama-3.2-3B via understandQuestion)
    // ----------------------------------------------------
    const understanding = await understandQuestion(effectiveQuestion, context.allSchemes, context.context || {}, { useAI: String(process.env.QUESTION_UNDERSTANDING_AI || 'false').toLowerCase() === 'true' });
    context.context = { ...(context.context || {}), questionUnderstanding: understanding };

    // ----------------------------------------------------
    // LAYER 2: Deterministic Golden Engine Execution (Full 700+ Lines Untouched)
    // ----------------------------------------------------
    const deterministicResult = await originalMainHandler(effectiveQuestion, lang, context);

    if (!deterministicResult || !deterministicResult.reply) {
        return deterministicResult;
    }

    // Persist clarification candidates in the session context even when an older
    // deterministic branch returned them only on the public result object. This
    // makes language/presentation follow-ups (`hindi me samjhaiye`) lossless and
    // avoids forcing a second semantic search that could reorder or broaden the
    // original candidate set. The candidates themselves remain registry-derived.
    if (String(deterministicResult.mode || '').toLowerCase() === 'clarification_needed'
        && Array.isArray(deterministicResult.candidates)
        && deterministicResult.candidates.length > 1) {
        const existingContext = deterministicResult.updatedContext || context.context || {};
        const existingPending = existingContext.pendingClarification;
        // IMPORTANT: multi-side comparison clarification stores its authoritative
        // candidate state in `groups` (one group per comparison side), not in a
        // flat `candidates` array. Never collapse that structure into the legacy
        // single-selection shape, otherwise a follow-up such as `3,2` loses the
        // second side and the deterministic comparison can never execute.
        const hasMultiComparisonState = existingPending?.kind === 'comparison_multi_selection'
            && Array.isArray(existingPending.groups)
            && existingPending.groups.length > 1;
        const hasAnyPendingState = Boolean(
            hasMultiComparisonState
            || existingPending?.kind === 'comparison_entity_selection'
            || existingPending?.kind === 'entity_selection'
            || Array.isArray(existingPending?.candidates) && existingPending.candidates.length
        );
        if (!hasAnyPendingState) {
            deterministicResult.updatedContext = {
                ...existingContext,
                pendingClarification: {
                    kind: deterministicResult.comparisonAmbiguity ? 'comparison_entity_selection' : 'entity_selection',
                    candidates: deterministicResult.candidates.slice(0, getSearchConfig().clarificationCandidateLimit).map(c => ({
                        id: c.id,
                        name: c.name,
                        type: c.type || 'scheme'
                    })),
                    createdFrom: String(question || '').trim()
                }
            };
        }
    }

    // Result contract guard: context-resolved factual follow-ups must retain
    // their canonical record on the public result object. The deterministic
    // engine remains authoritative; this only restores the record pointer from
    // the already-established session entity when a helper omitted it.
    if (!deterministicResult.scheme && deterministicResult.updatedContext?.activeEntity?.id) {
        const activeId = String(deterministicResult.updatedContext.activeEntity.id);
        const activeRecord = (context.allSchemes || []).find(r => String(r.id || r.scheme_id) === activeId);
        if (activeRecord && !['chit_chat', 'profile_ack', 'profile_view', 'profile_update'].includes(String(deterministicResult.mode || '').toLowerCase())) {
            deterministicResult.scheme = activeRecord;
        }
    }

    // ----------------------------------------------------
    // LAYER 3: Evidence Verification AI (Cross-Checker)
    // The Golden Engine remains authoritative. Recommendations/cards are
    // verified too, but are never replaced by free-form AI presentation.
    // ----------------------------------------------------
    const evidenceRecords = Array.isArray(deterministicResult.schemes)
        ? deterministicResult.schemes
        : (deterministicResult.scheme || deterministicResult.data || deterministicResult.calculation || null);
    const sourceEvidence = {
        understanding: understanding,
        matchedRecord: deterministicResult.scheme || null,
        calculation: deterministicResult.calculation || null,
        eligibility: deterministicResult.eligibility || deterministicResult.eligibility_profile || null,
        recommendations: evidenceRecords,
        engineResult: deterministicResult
    };

    let verification = { status: "NOT_VERIFIED", verified: false, reason: "Evidence AI verifier disabled" };
    const evidenceVerifyEnabled = String(process.env.AI_EVIDENCE_VERIFY || 'false').toLowerCase() === 'true';
    try {
        if (evidenceVerifyEnabled && typeof verifyEvidenceWithAI === 'function') {
            verification = await verifyEvidenceWithAI(question, understanding, sourceEvidence, deterministicResult);
        }
    } catch (verErr) {
        verification = { status: "NOT_VERIFIED", verified: false, reason: verErr.message || 'Verification error' };
        console.warn("[MainHandler] Verification unavailable:", verErr.message);
    }

    deterministicResult.aiAudit = {
        understandingSource: understanding?.source || 'deterministic',
        verificationStatus: verification.status,
        verificationReason: verification.reason || null,
        verifiedByAI: verification.status === 'PASS' && verification.verified === true,
        presentationByAI: false
    };

    // ----------------------------------------------------
    // LAYER 4 intentionally does not generate answers.
    // Final factual text is always produced by the deterministic engine
    // from schemes.json/services.json only.
    // ----------------------------------------------------
    deterministicResult.aiAudit.presentationByAI = false;

    // Final fail-closed gate: every factual response must be grounded in a
    // canonical record loaded from schemes.json/services.json. If grounding
    // cannot be proven, abstain instead of guessing or using outside knowledge.
    return enforceSourceAuthority(deterministicResult, effectiveQuestion, lang, { ...context, updatedContext: deterministicResult.updatedContext || null });
}

async function handleUserQuery(question, lang) {
    const context = {};
    return await mainHandler(question, lang, context);
}

module.exports = { mainHandler, handleUserQuery };



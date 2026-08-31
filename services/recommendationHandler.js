// services/recommendationHandler.js
const { searchAndFilterSchemes } = require('./search');
const { getSearchConfig } = require('./searchConfig');
const { findDistrictFromQuestion } = require('./districtHandler');

function norm(value) {
    return String(value || '').toLowerCase().normalize('NFKC').replace(/\s+/g, ' ').trim();
}

function asText(value) {
    if (Array.isArray(value)) return value.join(' ');
    return String(value || '');
}

function numericMaxLimitInLakh(raw) {
    const value = raw?.max_limit_value;
    if (Number.isFinite(Number(value)) && Number(value) > 0) return Number(value) / 100000;
    const txt = asText(raw?.max_limit).toLowerCase();
    const m = txt.match(/(\d+(?:\.\d+)?)\s*(?:lakh|lac|crore|करोड़|लाख)/i);
    if (!m) return null;
    const n = Number(m[1]);
    if (!Number.isFinite(n)) return null;
    return /crore|करोड़/i.test(m[0]) ? n * 100 : n;
}

function queryTerms(question) {
    return norm(question).split(/[^a-z0-9\u0900-\u097f]+/i).filter(t => t.length >= 4 && !/^(best|scheme|yojana|business|start|starting|mere|liye|kaun|which|what|kya|hai|hain|year|saal|lakh|crore|budget|amount|project|please|chahiye|mereko|mujhe)$/i.test(t));
}

function recommendationFit(raw, entities, question) {
    let score = 0;
    const q = norm(question);
    const amount = entities.amount != null ? Number(entities.amount) : null;
    const sector = norm(entities.sector || '');
    const category = norm(entities.user_category || '');
    const terms = queryTerms(question);

    // Eligibility is the first gate where structured age metadata exists.
    if (entities.age != null && raw.eligibility_profile?.age_rule?.type === 'explicit') {
        const age = Number(entities.age);
        const min = raw.eligibility_profile.age_rule.min;
        const max = raw.eligibility_profile.age_rule.max;
        if (min != null && age < Number(min)) return { score: -Infinity, reason: 'age_below_min' };
        if (max != null && age > Number(max)) return { score: -Infinity, reason: 'age_above_max' };
        score += 5000;
    }

    // Budget compatibility: prefer schemes whose published maximum can cover
    // the requested budget; strongly down-rank those whose stated ceiling is
    // below it. This is a generic compatibility signal, not a business rule.
    if (amount != null) {
        const maxLakh = numericMaxLimitInLakh(raw);
        if (maxLakh != null) {
            if (amount <= maxLakh) score += 2500;
            else score -= 6000;
            score += Math.max(0, 800 - Math.abs(maxLakh - amount) * 8);
        }
    }

    // Sector relevance comes from JSON metadata, descriptions and benefits.
    if (sector) {
        const sectorText = norm([
            raw.sector, raw.activities_covered, raw.objective, raw.objective_why,
            raw.description, raw.description_hi, raw.benefits, raw.benefits_hi,
            raw.keywords, raw.colloquial_searches
        ].map(asText).join(' '));
        if (sectorText.includes(sector)) score += 2600;
        else if (sector === 'manufacturing' && /manufactur|micro enterprise|उद्यम|विनिर्माण|उत्पादन/i.test(sectorText)) score += 1800;
        else if (sector === 'service' && /service|सेवा/i.test(sectorText)) score += 1800;
        else if (sector === 'textile' && /textile|garment|handloom|powerloom|silk|weaving|fabric|वस्त्र|परिधान|हैंडलूम|पावरलूम|रेशम|बुनाई|करघा/i.test(sectorText)) score += 3000;
        else score -= 1100;
    }

    // Category relevance from structured eligibility/beneficiary metadata.
    if (category) {
        const catText = norm([
            raw.eligibility, raw.eligibility_hi, raw.target_beneficiaries,
            raw.applicant_type, raw.benefits, raw.benefits_hi, raw.notes_hi, raw.notes_en
        ].map(asText).join(' '));
        const variants = category === 'special'
            ? ['special','sc','st','obc','women','woman','mahila','minority','pwd','अनुसूचित','महिला','विशेष']
            : ['general','सामान्य'];
        if (variants.some(v => catText.includes(v))) score += 900;
    }

    // Objective/query term relevance. Use only JSON text; no scheme names are
    // encoded here.
    const meta = norm([
        raw.name, raw.name_hi, raw.objective, raw.objective_why,
        raw.description, raw.description_hi, raw.benefits, raw.benefits_hi,
        raw.keywords, raw.colloquial_searches, raw.target_beneficiaries,
        raw.activities_covered, raw.sector
    ].map(asText).join(' '));
    for (const term of terms) if (meta.includes(term)) score += 180;

    // Financial intent is a strong generic relevance signal. A user asking for
    // a business loan should prefer records that actually expose loan/funding
    // data or a calculation model, rather than training/award/directory records
    // that merely mention business-related words.
    const financialQuery = /\b(?:loan|credit|funding|finance|subsidy|grant|assistance|paisa|paise|amount|budget|investment|business loan)\b|\u0932\u094b\u0928|\u0938\u092c\u094d\u0938\u093f\u0921\u0940|\u090b\u0923|\u0938\u0939\u093e\u092f\u0924\u093e/i.test(q);
    const financingAndSubsidy = /\b(?:loan|credit|finance|funding)\b|लोन|ऋण|वित्त/i.test(q) && /\b(?:subsidy|grant|assistance)\b|सब्सिडी|अनुदान|सहायता/i.test(q);
    if (financialQuery) {
        const financialText = norm([
            raw.loan_amount, raw.funding_amount, raw.max_limit, raw.subsidy_details,
            raw.central_assistance, raw.benefits, raw.benefits_hi, raw.calculation,
            raw.category, raw.category_hi
        ].map(asText).join(' '));
        if (raw.calculation || raw.loan_amount || raw.funding_amount || /loan|credit|funding|subsidy|grant|finance|\u0932\u094b\u0928|\u0938\u092c\u094d\u0938\u093f\u0921\u0940|\u0935\u093f\u0924\u094d\u0924/i.test(financialText)) score += 2200;
        else score -= 2600;
        if (financingAndSubsidy) {
            const creditCategory = /credit assistance|loan|credit|finance/i.test(norm(raw.category || raw.category_hi || ''));
            const benefitText = norm([raw.benefits, raw.benefits_hi, raw.subsidy_details, raw.central_assistance].map(asText).join(' '));
            score += creditCategory ? 4500 : -5000;
            if (/subsidy|grant|financial assistance|subsid/i.test(benefitText)) score += 3500;
        }
    }

    // New-business language gets a deterministic nudge where the record itself
    // signals startup/new-enterprise support.
    if (/\b(?:start|starting|startup|new|shuru|shuruat|naya|nayi|\u0936\u0941\u0930\u0942|\u0928\u092f\u093e)\b/i.test(q) && /new micro|new enterprise|startup|नई.*उद्यम|नए.*उद्यम|self employment|new unit|setting up/i.test(meta)) {
        score += 1800;
    }
    // Existing-business / expansion queries should prefer records that actually
    // expose expansion, operating-business or credit/upgradation support. This
    // prevents awards or unrelated marketing schemes from outranking financing
    // options simply because the requested budget is large.
    if (entities.business_type === 'existing') {
        const expansionText = norm([raw.description, raw.description_hi, raw.objective, raw.objective_why, raw.benefits, raw.benefits_hi, raw.category, raw.category_hi].map(asText).join(' '));
        if (/expan|upgrade|moderni|existing|operat|working capital|running business|interest subsidy|capital subsidy|loan|credit|finance/i.test(expansionText)) score += 1800;
        if (financialQuery && !raw.loan_amount && !raw.funding_amount && !/credit assistance|loan|credit|finance/i.test(norm(raw.category || raw.category_hi || ''))) score -= 2600;
    }

    // New-business + modest-project queries should prioritize schemes that
    // directly finance a new enterprise. Broad industrial policies can still be
    // useful, but they should not outrank a directly applicable credit scheme
    // merely because their published project ceiling is very large.
    const isNewBusiness = /\b(?:start|starting|startup|new|shuru|shuruat|naya|nayi|unit|business)\b|नया|नई|शुरू|व्यवसाय|इकाई/i.test(q);
    const creditDirect = /credit assistance|loan|credit|finance/i.test(norm(raw.category || raw.category_hi || '')) || Boolean(raw.loan_amount || raw.funding_amount);
    const broadPolicy = /policy|नीति/i.test(norm(raw.name || raw.name_hi || '')) && !creditDirect;
    const requestedLakh = amount != null ? Number(amount) : null;
    if (isNewBusiness && creditDirect) score += 3200;
    if (isNewBusiness && broadPolicy && requestedLakh != null && requestedLakh <= 50) score -= 2200;
    if (requestedLakh != null && requestedLakh <= 25 && creditDirect && /new|self employment|youth|employment|रोजगार|स्वरोजगार|युवा|नया|नई/i.test(meta)) score += 2200;

    return { score, reason: 'fit_scored' };
}

function roleMatchScore(raw, role, question) {
    const text = norm([
        raw.name, raw.name_hi, raw.category, raw.category_hi, raw.description, raw.description_hi,
        raw.objective, raw.objective_why, raw.benefits, raw.benefits_hi, raw.keywords,
        raw.colloquial_searches, raw.target_beneficiaries, raw.activities_covered, raw.training_details
    ].map(asText).join(' '));
    let score = 0;
    if (role === 'training') {
        if (/training|capacity building|skill|toolkit|प्रशिक्षण|कौशल|टूलकिट/i.test(text)) score += 5000;
        if (/capacity building|training/i.test(norm(raw.category || ''))) score += 1500;
    } else if (role === 'marketing') {
        if (/marketing|trade fair|export|e-commerce|promotion|विपणन|मार्केट/i.test(text)) score += 5000;
        if (/marketing/i.test(norm(raw.category || ''))) score += 1500;
    } else if (role === 'loan') {
        if (raw.calculation || raw.loan_amount || raw.funding_amount || /loan|credit|finance|funding|लोन|ऋण|वित्त/i.test(text)) score += 5000;
        if (/credit assistance|loan|credit/i.test(norm(raw.category || ''))) score += 1500;
        // For a broad 'loan + other support' request, prefer records that
        // combine financing with a structured subsidy/margin/interest benefit.
        // This is data-driven and keeps the first-step recommendation useful
        // without hard-coding a specific scheme name.
        if (raw.calculation && /subsidy|margin money|interest subsidy|financial assistance|grant|सब्सिडी|मार्जिन|ब्याज अनुदान/i.test(text)) score += 2500;
        if (/new micro enterprise|new enterprise|self employment|new unit|setting up new/i.test(text) && /loan|credit|finance/i.test(text)) score += 900;
    }
    const q = norm(question);
    if (/\b(?:new|start|startup|naya|nayi|shuru)\b|नया|शुरू/i.test(q) && /new enterprise|new micro|self employment|नई.*उद्यम|नया.*उद्यम/i.test(text)) score += 600;
    return score;
}

function buildMultiNeedRecommendations(question, entities, schemes, lang) {
    const q = norm(question);
    const needs = [];
    if (/\b(?:training|skill|course|kaushal)\b|प्रशिक्षण|कौशल/i.test(q)) needs.push('training');
    if (/\b(?:loan|credit|funding|finance|paisa|ऋण|लोन|पैसा)\b/i.test(q)) needs.push('loan');
    if (/\b(?:marketing|market|export|promotion|branding|e commerce|e-commerce)\b|मार्केटिंग|बाजार|निर्यात|प्रचार/i.test(q)) needs.push('marketing');
    // Loan is the primary starting point when multiple support needs are
    // requested; training and marketing are complementary tracks.
    needs.sort((a, b) => ({ loan: 0, training: 1, marketing: 2 }[a] ?? 9) - ({ loan: 0, training: 1, marketing: 2 }[b] ?? 9));

    const out = [];
    const used = new Set();
    for (const role of needs) {
        const ranked = schemes.map(raw => ({ raw, score: roleMatchScore(raw, role, question) + recommendationFit(raw, entities, question).score }))
            .filter(x => Number.isFinite(x.score) && x.score > 0)
            .sort((a,b)=>b.score-a.score);
        const pick = ranked.find(x => !used.has(String(x.raw.id || x.raw.scheme_id)));
        if (pick) {
            const id = String(pick.raw.id || pick.raw.scheme_id);
            used.add(id);
            const name = pick.raw.name || pick.raw.name_hi || pick.raw.scheme_name;
            out.push({ role, id, name, reason: role === 'training' ? 'training/skill support' : role === 'marketing' ? 'marketing/export support' : 'loan/financial support' });
        }
    }
    return out;
}

function recommendationReasons(raw, entities, question) {
    const q = norm(question);
    const reasons = [];
    const amount = entities.amount != null ? Number(entities.amount) : null;
    const age = entities.age != null ? Number(entities.age) : null;
    const sector = norm(entities.sector || '');
    const maxLakh = numericMaxLimitInLakh(raw);
    if (age != null && raw.eligibility_profile?.age_rule?.type === 'explicit') {
        const min = raw.eligibility_profile.age_rule.min;
        const max = raw.eligibility_profile.age_rule.max;
        if ((min == null || age >= Number(min)) && (max == null || age <= Number(max))) reasons.push(`age ${age} fits the structured age rule`);
    }
    if (amount != null && maxLakh != null) {
        if (amount <= maxLakh) reasons.push(`budget fits within the published ceiling of ₹${maxLakh} lakh`);
    }
    if (sector) {
        const sectorText = norm([raw.sector, raw.activities_covered, raw.objective, raw.objective_why, raw.description, raw.description_hi, raw.benefits, raw.benefits_hi].map(asText).join(' '));
        if (sectorText.includes(sector) || (sector === 'manufacturing' && /manufactur|micro enterprise|\u0935\u093f\u0928\u093f\u0930\u094d\u092e\u093e\u0923|\u0909\u0924\u094d\u092a\u093e\u0926\u0928/i.test(sectorText))) reasons.push(`relevant to ${sector}`);
    }
    if (/\b(?:loan|credit|funding|finance|subsidy|grant|business loan)\b|\u0932\u094b\u0928|\u0938\u092c\u094d\u0938\u093f\0921\u0940|\u090b\u0923/i.test(q) && (raw.calculation || raw.loan_amount || raw.funding_amount)) {
        reasons.push('has structured financial/loan information');
    }
    if (/\b(?:start|starting|startup|new|shuru|shuruat|naya|nayi)\b|\u0936\u0941\u0930\u0942|\u0928\u092f\u093e/i.test(q) && /new micro|new enterprise|startup|self employment|\u0928\u0908.*\u0909\u0926\u094d\u092f\u092e|\u0928\u090f.*\u0909\u0926\u094d\u092f\u092e/i.test(norm([raw.description, raw.description_hi, raw.objective_why, raw.eligibility, raw.benefits].map(asText).join(' ')))) {
        reasons.push('aligned with new-business/startup language');
    }
    return reasons.slice(0, 4);
}

function rankRecommendations(question, schemes, entities, limit = null) {
    const searchConfig = getSearchConfig();
    const requestedLimit = limit == null ? searchConfig.recommendationLimit : Number(limit);
    const effectiveLimit = Number.isFinite(requestedLimit) ? Math.max(1, Math.floor(requestedLimit)) : searchConfig.recommendationLimit;
    const searched = searchAndFilterSchemes(question, schemes, { limit: Math.max(effectiveLimit * searchConfig.recommendationSearchMultiplier, searchConfig.recommendationSearchMinCandidates), minScore: 0 });
    const wantsFinanceSubsidy = /\b(?:loan|credit|finance|funding|business loan)\b|लोन|ऋण|वित्त/i.test(norm(question)) && /\b(?:subsidy|grant|assistance)\b|सब्सिडी|अनुदान|सहायता/i.test(norm(question));

    // Generic finance+subsidy questions contain no scheme-specific lexical
    // anchor, so a lexical search may return nothing or an irrelevant record.
    // In that case rank the entire canonical scheme dataset using only its JSON
    // financial/category metadata. This keeps the answer data-only while still
    // allowing a meaningful recommendation for natural language requests.
    let base = searched;
    if (wantsFinanceSubsidy) {
        const seen = new Set(searched.map(x => String(x.scheme_id || x.id || x._raw?.id || '')));
        const supplemental = schemes.map(raw => ({
            ...(raw || {}),
            _raw: raw,
            scheme_id: raw?.id || raw?.scheme_id,
            name: raw?.name || raw?.scheme_name || raw?.title,
            category: raw?.category || raw?.category_hi || 'General',
            score: 0
        })).filter(x => !seen.has(String(x.scheme_id || '')));
        base = [...searched, ...supplemental];
    }

    const ranked = base.map(item => {
        const raw = item._raw || item;
        if (wantsFinanceSubsidy && !/credit assistance|loan|credit|finance/i.test(norm(raw.category || raw.category_hi || '')) && !raw.loan_amount && !raw.funding_amount) return null;
        const fit = recommendationFit(raw, entities, question);
        const reasons = recommendationReasons(raw, entities, question);
        const lexicalScore = Math.min(1500, Math.max(0, Number(item.score) || 0));
        return { item: { ...item, _recommendationReasons: reasons }, fit, combined: (Number.isFinite(fit.score) ? fit.score : -1e9) + lexicalScore };
    }).filter(Boolean).filter(x => Number.isFinite(x.fit.score)).sort((a,b) => b.combined - a.combined || b.item.score - a.item.score);
    return ranked.slice(0, effectiveLimit).map(x => x.item);
}


function rankExpansionAlternatives(question, schemes, entities, limit = null) {
    const requestedLimit = limit == null ? getSearchConfig().expansionAlternativesLimit : Number(limit);
    const effectiveLimit = Number.isFinite(requestedLimit) ? Math.max(1, Math.floor(requestedLimit)) : getSearchConfig().expansionAlternativesLimit;
    const q = norm(question);
    const existingSignals = /existing|already|expansion|expand|upgrade|moderni|running business|working capital|पुरानी इकाई|मौजूदा|विस्तार|उन्नयन|आधुनिकीकरण/i;
    const candidates = [];

    for (const raw of (schemes || [])) {
        if (!raw || raw._isService || raw.record_type === 'Service') continue;
        const text = norm([
            raw.name, raw.name_hi, raw.category, raw.category_hi, raw.description,
            raw.description_hi, raw.objective, raw.objective_why, raw.benefits,
            raw.benefits_hi, raw.eligibility, raw.eligibility_hi,
            raw.target_beneficiaries, raw.keywords
        ].map(asText).join(' '));

        const newOnly = /new micro enterprise|new enterprise|new unit|setting up new/i.test(text)
            && !/existing|upgrade|expansion|operating|running business/i.test(text);
        if (newOnly) continue;

        const financing = Boolean(raw.loan_amount || raw.funding_amount || raw.calculation)
            || /loan|credit|finance|funding|capital subsidy|interest subsidy|financial assistance|ऋण|लोन|वित्त|पूंजी सब्सिडी|ब्याज सब्सिडी/i.test(text);
        const existingSupport = /existing|upgrade|expansion|operating|running business|working capital|interest subsidy|capital subsidy|उन्नयन|विस्तार|मौजूदा/i.test(text);

        // For an individual MSME expansion question, cluster-level infrastructure
        // schemes (CFC/SPV/cluster-development) are not direct financing
        // alternatives unless the user explicitly asks for that cluster context.
        const clusterCueInQuestion = /cluster|cfc|spv|common facility|cluster development|क्लस्टर|सीएफसी|एसपीवी/i.test(q);
        const clusterOnlyRecord = /cluster development|common facility|cfc|spv|cluster infrastructure|क्लस्टर|कॉमन फैसिलिटी/i.test(text);
        if (!clusterCueInQuestion && clusterOnlyRecord) continue;

        // Likewise, keep sector-specific policy recommendations only when the
        // user has supplied the matching sector/product context.
        const hasExplicitSectorCue = Boolean(entities.sector) || /textile|garment|handloom|powerloom|textile|वस्त्र|हैंडलूम|पावरलूम/i.test(q);
        const sectorSpecificRecord = /textile|garment|handloom|powerloom|वस्त्र|हैंडलूम|पावरलूम/i.test(text);
        if (sectorSpecificRecord && !hasExplicitSectorCue) continue;

        // Do not recommend awards, certificates, pure training or generic
        // marketing records as financing alternatives for an expansion query
        // unless the user explicitly asked for that type of support.
        const nonFinance = /award|पुरस्कार|certificate|certification|training|toolkit|mice promotion|marketing promotion|marketing assistance/i.test(text);
        if (!financing && nonFinance) continue;

        // ODOP-specific financing should only enter the shortlist when the user
        // actually indicates an ODOP/product context.
        if (/odop|district-specific|odop product|ओडीओपी|जनपद के विशिष्ट उत्पाद/i.test(text) && !/odop|odop product|ओडीओपी/i.test(q)) continue;

        let score = 0;
        if (existingSupport) score += 7000;
        if (financing) score += 5000;
        if (raw.calculation) score += 1200;
        if (raw.loan_amount || raw.funding_amount) score += 1500;
        if (/credit assistance|loan|credit|finance/i.test(norm(raw.category || raw.category_hi || ''))) score += 900;
        if (/valid udyam registration|capital subsidy|interest subsidy/i.test(text)) score += 1700;
        if (/collateral-free|tarun plus|working capital|formal access to credit/i.test(text)) score += 1400;
        if (/3\+ years|three years|existing.*enterprise|operating.*enterprise/i.test(text)) score += 1400;

        const maxLakh = numericMaxLimitInLakh(raw);
        const amount = entities.amount != null ? Number(entities.amount) : null;
        if (amount != null && maxLakh != null) {
            if (amount <= maxLakh) score += 1500;
            else score += 350; // partial financing/support may still be useful
        }

        // Keep generic search relevance as a small tie-breaker only.
        if (existingSignals.test(q)) score += 800;
        if (score <= 0) continue;

        const reasons = [];
        if (existingSupport) reasons.push('existing-business/expansion support signals in canonical data');
        if (financing) reasons.push('financial/upgrade support is present in canonical data');
        if (amount != null && maxLakh != null && amount > maxLakh) {
            reasons.push(`published ceiling does not cover the full ₹${amount} lakh request`);
        }
        candidates.push({ raw, score, reasons: reasons.slice(0, 3) });
    }

    candidates.sort((a, b) => b.score - a.score || String(a.raw.id).localeCompare(String(b.raw.id)));
    const seen = new Set();
    return candidates.filter(x => {
        const id = String(x.raw.id || x.raw.scheme_id || '');
        if (!id || seen.has(id)) return false;
        seen.add(id);
        return true;
    }).slice(0, effectiveLimit);
}

async function handleRecommendation(nluResult, lang, context) {
    const entities = nluResult.entities || {};
    const schemes = (context.schemes || []).filter(s => s && !s._isService && s.record_type !== 'Service');
    const question = nluResult.originalQuestion || nluResult.query || '';

    const hasMultiSupportNeed = /\b(?:training|skill|course|loan|credit|funding|finance|marketing|export|promotion)\b|प्रशिक्षण|कौशल|लोन|ऋण|वित्त|मार्केटिंग|निर्यात|प्रचार/i.test(question);
    if (entities.ask_age_based_recommendation && !hasMultiSupportNeed) {
        const age = entities.age != null ? Number(entities.age) : null;
        if (!Number.isFinite(age) || age <= 0) {
            return { reply: lang === 'hi' ? 'कृपया अपनी उम्र बताइए ताकि मैं आयु-आधारित योजनाएँ सुझा सकूँ।' : 'Please tell me your age.', mode: 'age_required', score: 50 };
        }

        // Age filter happens before relevance ranking. Unknown-age records are
        // excluded from the age-specific list rather than being guessed eligible.
        const ageEligible = schemes.filter(s => {
            const p = s.eligibility_profile || {};
            // Age-specific recommendations must be based on an explicit structured
            // age rule. Never assume an unknown age constraint means eligible.
            if (p.applicant_scope !== 'individual' && p.applicant_scope !== 'mixed') return false;
            if (p.age_rule?.type !== 'explicit') return false;
            const min = p.age_rule.min, max = p.age_rule.max;
            if (min != null && age < Number(min)) return false;
            if (max != null && age > Number(max)) return false;
            return true;
        });

        const ranked = rankRecommendations(question, ageEligible, entities);
        if (!ranked.length) {
            return { reply: lang === 'hi' ? `आपकी उम्र **${age} वर्ष** के लिए वर्तमान डेटा में कोई स्पष्ट आयु-मान्य योजना नहीं मिली।` : `I couldn't find a clearly age-eligible scheme for age ${age}.`, mode: 'no_recommendation', score: 30 };
        }
        const list = ranked.map(s => ({ id: s.scheme_id || 'N/A', name: s.name || 'N/A', category: s.category || 'General', reasons: s._recommendationReasons || [] }));
        return {
            component: 'SchemeCardList',
            title: lang === 'hi' ? `आपकी उम्र **${age} वर्ष** के आधार पर प्रमुख विकल्प:` : `Top options for age ${age}:`,
            schemes: list,
            mode: 'recommendation',
            score: 92,
            reply: lang === 'hi' ? `उम्र और उपलब्ध JSON-आधारित पात्रता/संगतता के आधार पर ये योजनाएँ पहले जाँचने योग्य हैं।` : `These are the leading options after age eligibility and data-backed fit checks.`,
            updatedContext: { activeEntities: ranked.map(s => ({ type: 'scheme', id: s.scheme_id })), recommendationCandidates: ranked.map(s => ({ type: 'scheme', id: s.scheme_id })), recommendationQuery: question, recommendationEntities: entities }
        };
    }

    const needPlan = buildMultiNeedRecommendations(question, entities, schemes, lang);
    if (needPlan.length >= 2) {
        const lines = needPlan.map(item => `${item.role === 'training' ? '🎓' : item.role === 'marketing' ? '📣' : '💰'} **${item.role.charAt(0).toUpperCase() + item.role.slice(1)}:** ${item.name} — ${item.reason}`).join('\n');
        const first = needPlan[0];
        return {
            component: 'SchemeCardList',
            title: lang === 'hi' ? 'आपकी तीन जरूरतों के लिए प्रारंभिक योजना विकल्प:' : 'Initial scheme options for your stated needs:',
            schemes: needPlan.map(x => ({ id: x.id, name: x.name, category: 'Recommended', reasons: [x.reason] })),
            mode: 'recommendation', score: 96,
            reply: lang === 'hi'
                ? `${lines}\n\n**पहला कदम:** आपके loan + support वाले profile के लिए पहले **${first.name}** की पात्रता/शर्तें जाँचें; बाकी support schemes को parallel में देखें।`
                : `${lines}\n\n**First step:** For your loan + support profile, check **${first.name}** first; review the complementary support schemes in parallel.`,
            updatedContext: { activeEntities: needPlan.map(x => ({ type: 'scheme', id: x.id })), recommendationCandidates: needPlan.map(x => ({ type: 'scheme', id: x.id })), recommendationQuery: question, recommendationEntities: entities }
        };
    }

    const ranked = rankRecommendations(question, schemes, entities);
    if (!ranked.length) return null;
    const recommendationList = ranked.map(item => ({ id: item.scheme_id || item.id || 'N/A', name: item.name || 'N/A', category: item.category || item.category_hi || 'General', reasons: item._recommendationReasons || [] }));
    if (entities.advisor_bundle) {
        const top = ranked[0]._raw || ranked[0];
        const topName = top.name || top.name_hi || top.scheme_name || top.title || 'शीर्ष योजना';
        const benefits = Array.isArray(top.benefits_hi) ? top.benefits_hi.filter(Boolean).slice(0,3) : (Array.isArray(top.benefits) ? top.benefits.filter(Boolean).slice(0,3) : []);
        const docs = Array.isArray(top.required_documents) ? top.required_documents.filter(Boolean).slice(0,6) : [];
        const portal = top.application_portal || top.official_portal || top.source_url || null;
        const process = Array.isArray(top.application_process_hi) ? top.application_process_hi.slice(0,5) : (Array.isArray(top.application_process) ? top.application_process.slice(0,5) : []);
        const why = recommendationReasons(top, entities, question);
        const sections = [];
        sections.push(`🏆 **सबसे पहले जाँचें: ${topName}**`);
        if (why.length) sections.push(`**क्यों:** ${why.join('; ')}`);
        if (benefits.length) sections.push(`**मुख्य लाभ:**\n${benefits.map(x=>`• ${x}`).join('\n')}`);
        if (docs.length) sections.push(`**उपलब्ध दस्तावेज़:**\n${docs.map(x=>`• ${x}`).join('\n')}`);
        if (process.length) sections.push(`**आवेदन:**\n${process.map((x,i)=>`${i+1}. ${x}`).join('\n')}`);
        if (portal) sections.push(`🔗 **आधिकारिक पोर्टल/स्रोत:** ${portal}`);
        const district = findDistrictFromQuestion(question, context.services || []);
        if (district) {
            const d = district.dic || {};
            if (d.address || d.phone) {
                const map = d.gmaps_link || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.office_name||'District Industries Centre'}, ${d.address||district.name}, Uttar Pradesh`)}`;
                sections.push(`🏢 **स्थानीय सहायता — ${district.name}:**\nDIC: ${d.office_name || 'District Industries Centre'}\nपता: ${d.address || 'उपलब्ध नहीं'}\nफोन: ${d.phone || 'उपलब्ध नहीं'}\nमैप: ${map}`);
            } else if (district.official_district_portal) {
                sections.push(`🏢 **स्थानीय सहायता — ${district.name}:** इस जिले के DIC का current verified contact record उपलब्ध नहीं है; official district portal देखें: ${district.official_district_portal}`);
            }
        }
        sections.push(`\n**अन्य उपयुक्त विकल्प:**\n${recommendationList.slice(0,4).map((x,i)=>`${i+1}. **${x.name}**${x.reasons?.length ? ` — ${x.reasons[0]}` : ''}`).join('\n')}`);
        return {
            component:'AdvisorBundle', title:lang==='hi'?'आपके लिए योजनाओं की प्राथमिकता और अगला कदम:':'Your ranked schemes and next steps:',
            schemes:recommendationList, mode:'recommendation', score:97, reply:sections.join('\n\n'),
            updatedContext:{ activeEntities:ranked.map(item=>({type:'scheme',id:item.scheme_id||item.id})), recommendationCandidates:ranked.map(item=>({type:'scheme',id:item.scheme_id||item.id})), recommendationQuery:question, recommendationEntities:entities }
        };
    }
    const namesLine = recommendationList.slice(0, 5).map((x, i) => `${i + 1}. **${x.name}**`).join('\n');
    return {
        component: 'SchemeCardList',
        title: lang === 'hi' ? 'उपलब्ध जानकारी के आधार पर सुझाई गई योजनाएँ:' : 'Recommended schemes based on the available information:',
        schemes: recommendationList,
        mode: 'recommendation',
        score: 90,
        reply: lang === 'hi' ? `पात्रता, बजट संगतता और उपलब्ध JSON डेटा के आधार पर ये विकल्प पहले जाँचने योग्य हैं:\n\n${namesLine}` : `These options are ranked using eligibility, budget compatibility, and available JSON evidence:\n\n${namesLine}`,
        updatedContext: { activeEntities: ranked.map(item => ({ type: 'scheme', id: item.scheme_id })), recommendationCandidates: ranked.map(item => ({ type: 'scheme', id: item.scheme_id })), recommendationQuery: question, recommendationEntities: entities }
    };
}

module.exports = { handleRecommendation, rankRecommendations, recommendationFit, rankExpansionAlternatives, buildMultiNeedRecommendations };

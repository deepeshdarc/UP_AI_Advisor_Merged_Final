// services/responseBuilders.js

/**
 * Builds a detailed, data-driven response for a given scheme object.
 * @param {object} scheme - The raw scheme object.
 * @param {string} lang - The language ('hi' or 'en').
 * @returns {object} A response payload object.
 */
function localizedArray(raw, field, lang) {
    const hi = `${field}_hi`;
    if (lang === 'hi' && raw?.[hi] !== undefined && raw?.[hi] !== null && String(raw[hi]).trim() !== '') return raw[hi];
    return raw?.[field];
}

function localizedValue(raw, field, lang) {
    const hi = `${field}_hi`;
    if (lang === 'hi' && raw?.[hi]) return raw[hi];
    return raw?.[field];
}

function listMarkdown(data, ordered = false) {
    if (!Array.isArray(data)) return data ? String(data) : '';
    if (!data.length) return '';
    return data.map((item, index) => `${ordered ? `${index + 1}.` : '-'} ${String(item)}`).join('\n');
}

function markdownTable(rows) {
    const valid = rows.filter(r => r && r[0] && r[1] !== undefined && r[1] !== null && String(r[1]).trim() !== '');
    if (!valid.length) return '';
    return [
        '| जानकारी | विवरण |',
        '|---|---|',
        ...valid.map(([k,v]) => `| ${String(k).replace(/\|/g, '\\|')} | ${String(v).replace(/\|/g, '\\|')} |`)
    ].join('\n');
}

function orderedTextList(value) {
    if (Array.isArray(value)) return listMarkdown(value, true);
    const text = String(value || '').trim();
    if (!text) return '';
    const parts = text
        .split(/(?=\b\d+[.)]\s*)/)
        .map(x => x.trim())
        .filter(Boolean)
        .map((x, i) => /^\d+[.)]/.test(x) ? x.replace(/^(\d+)[.)]\s*/, '$1. ') : `${i + 1}. ${x}`);
    return parts.join('\n');
}

function buildDetailedSchemeResponse(scheme, lang) {
    const raw = scheme?._raw || scheme || {};
    const name = lang === 'hi' && raw.name_hi ? raw.name_hi : (raw.name || raw.scheme_name || 'योजना');
    const lines = [`## ✅ ${name}`, ''];

    const overview = markdownTable([
        ['विभाग / Department', localizedValue(raw, 'department', lang)],
        ['श्रेणी / Category', localizedValue(raw, 'category', lang)],
        ['अधिकतम सीमा / Maximum Limit', localizedValue(raw, 'max_limit', lang)],
        ['आधिकारिक पोर्टल / Official Portal', raw.official_portal ? `[${raw.official_portal}](${raw.official_portal})` : null],
        ['डेटा सत्यापन / Data verification', raw.process_verified_date || raw.last_updated || null]
    ]);
    if (overview) lines.push('### 📌 एक नज़र में', overview, '');

    if (raw.description || raw.objective) {
        lines.push('### 📝 संक्षिप्त जानकारी');
        const description = localizedValue(raw, 'description', lang);
        const objective = localizedValue(raw, 'objective', lang);
        if (description) lines.push(String(description));
        if (objective) lines.push(`\n**उद्देश्य:** ${objective}`);
        lines.push('');
    }

    const eligibility = localizedArray(raw, 'eligibility', lang);
    if ((Array.isArray(eligibility) || typeof eligibility === 'string') && String(eligibility).trim()) {
        lines.push('### 👤 पात्रता');
        lines.push(listMarkdown(eligibility));
        lines.push('');
    }

    const benefits = localizedArray(raw, 'benefits', lang);
    if ((Array.isArray(benefits) || typeof benefits === 'string') && String(benefits).trim()) {
        lines.push('### 🎯 प्रमुख लाभ');
        lines.push(listMarkdown(benefits));
        lines.push('');
    }

    const financial = localizedValue(raw, 'subsidy_details', lang) || localizedValue(raw, 'loan_details', lang) || localizedValue(raw, 'loan_amount', lang);
    if (financial) {
        lines.push('### 💰 वित्तीय सहायता');
        lines.push(String(financial));
        lines.push('');
    }

    const documents = localizedArray(raw, 'required_documents', lang);
    if ((Array.isArray(documents) || typeof documents === 'string') && String(documents).trim()) {
        lines.push('### 📄 आवश्यक दस्तावेज़');
        lines.push(listMarkdown(documents));
        lines.push('');
    }

    const applicationProcess = localizedValue(raw, 'application_process', lang);
    if (applicationProcess) {
        lines.push('### 🧭 आवेदन प्रक्रिया');
        lines.push(orderedTextList(applicationProcess));
        lines.push('');
    }

    const officialDoc = raw.go_link || raw.source_url || raw.process_source || raw.official_portal || raw.application_portal || null;
    if (officialDoc) {
        lines.push('### 📜 आधिकारिक स्रोत / GO / दस्तावेज़');
        lines.push(lang === 'hi'
            ? `**आधिकारिक स्रोत:** [सरकारी स्रोत खोलें](${officialDoc})`
            : `**Official source:** [Open government source](${officialDoc})`);
        if (raw.go_link && raw.go_link !== officialDoc) lines.push(lang === 'hi' ? `**GO/दस्तावेज़:** [खोलें](${raw.go_link})` : `**GO/document:** [Open](${raw.go_link})`);
        lines.push('');
    }

    const sourceNote = raw.source_verification_note || raw.verification_note;
    if (sourceNote) {
        lines.push(lang === 'hi' ? `> ℹ️ स्रोत नोट: ${sourceNote}` : `> Source note: ${sourceNote}`);
        lines.push('');
    }

    return { reply: lines.join('\n').trim(), mode: 'scheme_detail_full', score: 100, scheme: raw };
}

function buildDetailedServiceResponse(service, lang) {
    const raw = service?._raw || service || {};
    const name = lang === 'hi' && raw.name_hi ? raw.name_hi : (raw.name || raw.scheme_name || 'सेवा');
    const lines = [`## 🛠️ ${name}`, ''];
    const overview = markdownTable([
        ['विभाग / Department', localizedValue(raw, 'department', lang)],
        ['श्रेणी / Category', localizedValue(raw, 'category', lang)],
        ['आधिकारिक पोर्टल / Official Portal', raw.official_portal || raw.go_link ? `[${raw.official_portal || raw.go_link}](${raw.official_portal || raw.go_link})` : null]
    ]);
    if (overview) lines.push('### 📌 एक नज़र में', overview, '');
    const serviceDescription = localizedValue(raw, 'description', lang);
    if (serviceDescription) lines.push('### 📝 विवरण', String(serviceDescription), '');
    const benefits = (lang === 'hi' ? (raw.key_benefits_hi || raw.benefits_why_hi || raw.benefits_hi) : null) || raw.key_benefits || raw.benefits_why || raw.benefits;
    if (Array.isArray(benefits) && benefits.length) lines.push('### 🎯 प्रमुख लाभ', listMarkdown(benefits), '');
    const serviceEligibility = localizedArray(raw, 'eligibility', lang);
    if ((Array.isArray(serviceEligibility) || typeof serviceEligibility === 'string') && String(serviceEligibility).trim()) lines.push('### 👤 पात्रता', listMarkdown(serviceEligibility), '');
    return { reply: lines.join('\n').trim(), mode: 'service_detail_full', score: 100, scheme: raw };
}

function buildPortalResponse(record, lang) {
    const raw = record?._raw || record || {};
    const name = (lang === 'hi' && raw.name_hi) ? raw.name_hi : (raw.name || raw.scheme_name || 'This record');
    // For an explicit `official portal` request, prefer the actual application
    // portal when the record distinguishes it from an informational scheme page.
    // Fall back to the informational official portal/GO only when no application
    // portal is available.
    const url = raw.application_portal || raw.official_portal || raw.go_link || raw.portal || null;
    if (!url) {
        return {
            reply: lang === 'hi'
                ? `**${name}** के लिए आधिकारिक पोर्टल की जानकारी वर्तमान डेटा में उपलब्ध नहीं है।`
                : `The official portal for **${name}** is not available in the current data.`,
            mode: raw.record_type === 'Service' || raw._isService ? 'service_detail_full' : 'scheme_detail_full',
            score: 80,
            scheme: raw
        };
    }
    let reply = lang === 'hi'
        ? `**${name}** का आधिकारिक पोर्टल:\n${url}`
        : `Official portal for **${name}**:\n${url}`;
    const doc = raw.go_link || raw.process_source || raw.source_url || null;
    if (doc && doc !== url) reply += lang === 'hi' ? `\n\n📜 **GO/दस्तावेज़:** ${doc}` : `\n\n📜 **GO/document:** ${doc}`;
    return { reply, mode: 'info_get', score: 100, scheme: raw };
}

function buildLoanInfoResponse(record, lang) {
    const raw = record?._raw || record || {};
    const name = (lang === 'hi' && raw.name_hi) ? raw.name_hi : (raw.name || raw.scheme_name || 'This scheme');
    const loan = raw.loan_amount || raw.funding_amount || raw.max_limit || raw.loan_limit || null;
    if (!loan) return null;
    const benefits = localizedArray(raw, 'benefits', lang) || [];
    const categories = Array.isArray(benefits) ? benefits.filter(x => /shishu|kishor|tarun|loan|ऋण/i.test(String(x))) : [];
    let reply = lang === 'hi'
        ? `## 💰 ${name} — ऋण जानकारी\n\n| जानकारी | विवरण |\n|---|---|\n| अधिकतम ऋण | ${loan} |`
        : `## 💰 ${name} — Loan Information\n\n| Information | Details |\n|---|---|\n| Maximum loan | ${loan} |`;
    if (categories.length) reply += lang === 'hi'
        ? `\n\n### 📊 ऋण श्रेणियाँ\n${categories.map((x,i) => `${i + 1}. ${x}`).join('\n')}`
        : `\n\n### 📊 Loan Categories\n${categories.map((x,i) => `${i + 1}. ${x}`).join('\n')}`;
    return { reply, mode: 'info_get', score: 100, scheme: raw };
}

function buildRequestedFieldResponse(record, question, lang) {
    const raw = record?._raw || record || {};
    const q = String(question || '').toLowerCase();
    if (/\b(?:official\s+portal|portal|website|url)\b|पोर्टल|वेबसाइट|वेब साइट/i.test(q)) return buildPortalResponse(raw, lang);
    if (/\b(?:documents?|papers?|proof)\b|दस्तावेज|कागजात|प्रमाणपत्र/i.test(q)) {
        const docs = raw.required_documents || raw.documents_required || raw.documents;
        if (!docs) return null;
        const list = Array.isArray(docs) ? docs.map(x => `• ${x}`).join('\n') : `• ${docs}`;
        return { reply: lang === 'hi' ? `**${raw.name_hi || raw.name}** के लिए आवश्यक दस्तावेज़:\n\n${list}` : `Required documents for **${raw.name}**:\n\n${list}`, mode: 'documents', score: 100, scheme: raw };
    }
    if (/\b(?:subsidy|grant|assistance|subsidised|subsidized)\b|सब्सिडी|अनुदान|सहायता|मार्जिन मनी/i.test(q)) {
        const subsidy = raw.subsidy_details || raw.subsidy_percentage || raw.central_assistance;
        if (subsidy) {
            return { reply: lang === 'hi' ? `### 💰 सब्सिडी / सहायता\n\n**${raw.name_hi || raw.name}** के लिए उपलब्ध संरचित जानकारी:\n\n${subsidy}` : `### 💰 Subsidy / Assistance\n\nAvailable structured information for **${raw.name}**:\n\n${subsidy}`, mode: 'info_get', score: 100, scheme: raw };
        }
        if (!raw.calculation) {
            return { reply: lang === 'hi' ? `### ℹ️ सब्सिडी की जानकारी\n\n**${raw.name_hi || raw.name}** के वर्तमान सत्यापित डेटा में कोई अलग **सब्सिडी/अनुदान घटक** दर्ज नहीं है। यह रिकॉर्ड मुख्यतः ऋण/वित्तीय सहायता की जानकारी देता है।` : `### ℹ️ Subsidy information\n\nThe current verified record for **${raw.name}** does not define a separate **subsidy/grant component**. This record primarily describes loan/financial assistance information.`, mode: 'info_get', score: 100, scheme: raw };
        }
    }
    if (/\b(?:loan|loan amount|kitna loan|kitni loan)\b|ऋण|लोन|कितना लोन/i.test(q) && !raw.calculation) return buildLoanInfoResponse(raw, lang);
    if (/\b(?:interest|interest rate|ब्याज)\b/i.test(q)) {
        const rate = raw.interest_rate || raw.interest || raw.rate || null;
        if (rate) return { reply: lang === 'hi' ? `**${raw.name_hi || raw.name}** की ब्याज दर: ${rate}` : `Interest information for **${raw.name}**: ${rate}`, mode: 'info_get', score: 100, scheme: raw };
    }
    return null;
}

module.exports = {
    buildDetailedSchemeResponse,
    buildDetailedServiceResponse,
    buildPortalResponse,
    buildLoanInfoResponse,
    buildRequestedFieldResponse
};
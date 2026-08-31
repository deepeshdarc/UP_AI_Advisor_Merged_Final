// services/infoHandler.js
const { searchScheme } = require('./search');

async function handleInfoQuery(nluResult, lang, context) {
    const { originalQuestion, intent, entities } = nluResult;
    const { allSchemes, activeScheme } = context; // ✅ Use activeScheme from context

    // 1. Find the target scheme from the query or session
    let scheme = null;
    const schemeNameFromQuery = entities.scheme_name;

    // ✅ Prioritize the active scheme from the session context if it exists
    if (activeScheme) {
        scheme = activeScheme;
    } else {
        // Fallback to searching by name only if no active scheme is in the context
        if (schemeNameFromQuery) {
            scheme = searchScheme(schemeNameFromQuery, allSchemes);
        }
    }

    if (!scheme) {
        return {
            reply: lang === 'hi' ? 'कृपया योजना का नाम बताएं जिसके बारे में आप जानना चाहते हैं।' : 'Please specify the scheme you are asking about.',
            mode: 'clarification_needed'
        };
    }

    const rawScheme = scheme._raw || scheme;
    const schemeName = rawScheme.name_hi && lang === 'hi' ? rawScheme.name_hi : rawScheme.name;

    // 2. Handle CONTACT_INFO intent
    if (intent === 'CONTACT_INFO') {
        const contactInfo = rawScheme.contact_info;
        const helpline = rawScheme.helpline_number;
        const agency = rawScheme.implementing_agency;

        if (contactInfo || helpline || agency) {
            const reply = lang === 'hi'
                ? `**${schemeName}** के लिए संपर्क जानकारी:\n\n${contactInfo ? `- **संपर्क:** ${contactInfo}\n` : ''}${helpline ? `- **हेल्पलाइन:** ${helpline}\n` : ''}${agency ? `- **नोडल एजेंसी:** ${agency}\n` : ''}\nअधिक जानकारी के लिए, आप अपने जिले के उद्योग केंद्र (DIC) से संपर्क कर सकते हैं।`
                : `Contact Information for **${schemeName}**:\n\n${contactInfo ? `- **Contact:** ${contactInfo}\n` : ''}${helpline ? `- **Helpline:** ${helpline}\n` : ''}${agency ? `- **Nodal Agency:** ${agency}\n` : ''}\nFor more details, you can contact your District Industries Centre (DIC).`;
            return { reply, mode: 'contact_info' };
        }
    }

    // 3. Handle PROCESS_STEPS intent
    if (intent === 'PROCESS_STEPS') {
        const process = rawScheme.application_process;
        const portal = Array.isArray(rawScheme.application_portal) ? rawScheme.application_portal.join(', ') : rawScheme.application_portal;

        if (process || portal) {
            const reply = lang === 'hi'
                ? `**${schemeName}** के लिए आवेदन प्रक्रिया:\n\n${process ? `- **प्रक्रिया:** ${process}\n` : ''}${portal ? `- **पोर्टल:** ${portal}\n` : ''}`
                : `Application Process for **${schemeName}**:\n\n${process ? `- **Process:** ${process}\n` : ''}${portal ? `- **Portal:** ${portal}\n` : ''}`;
            return { reply, mode: 'process_steps' };
        }
    }

    // Fallback if no specific info is found in the JSON
    const fallbackReply = lang === 'hi'
        ? `**${schemeName}** के लिए विस्तृत जानकारी आधिकारिक पोर्टल पर उपलब्ध है। अधिक सहायता के लिए आप अपने जिले के उद्योग केंद्र (DIC) से संपर्क कर सकते हैं।`
        : `Detailed information for **${schemeName}** is available on the official portal. For further assistance, you can contact your District Industries Centre (DIC).`;

    return { reply: fallbackReply, mode: 'info_fallback' };
}

module.exports = { handleInfoQuery };